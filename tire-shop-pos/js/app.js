// State Management
let currentUser = null;
let cart = [];
let inventory = [];
let settings = {};
let currentReportSales = [];
let hasShownLowStockWarning = false;

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    // Check if user was logged in previously (mock auth)
    const savedUser = localStorage.getItem('logged_in_user');
    if (savedUser) {
        currentUser = JSON.parse(savedUser);
        document.getElementById('userDisplayName').innerText = currentUser.email;
        showApp();
        initApp();
    } else {
        showAuth();
    }

    // Start Clock
    setInterval(updateClock, 1000);
    updateClock();

    // Event Listeners
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
});

// Navigation
function navigateTo(viewId) {
    // Hide all views
    document.querySelectorAll('.view-section').forEach(el => el.classList.add('hidden'));
    
    // Show target view
    document.getElementById('view-' + viewId).classList.remove('hidden');

    // Update active nav safely
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    const targetNav = document.querySelector(`.nav-item[onclick*="${viewId}"]`);
    if (targetNav) {
        targetNav.classList.add('active');
    }

    // Update Titles
    const titles = {
        'pos': 'Point of Sale (බිල්පත්)',
        'inventory': 'Inventory (ටයර් තොගය)',
        'reports': 'Reports (වාර්තා)',
        'settings': 'Settings (සැකසුම්)',
        'creditbook': 'ණය පොත (Credit Book)'
    };
    document.getElementById('pageTitle').innerText = titles[viewId];

    // Specific logic per view
    if (viewId === 'inventory') loadInventory();
    if (viewId === 'reports') loadReports();
    if (viewId === 'settings') loadSettingsToForm();
    if (viewId === 'pos') renderPOSItems();
    if (viewId === 'creditbook') loadCreditBook('Pending');
}

// Authentication
function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const pass = document.getElementById('loginPassword').value;
    const errorEl = document.getElementById('authError');

    // MOCK AUTHENTICATION
    if (email === 'admin@autotire.com' && pass === 'admin123') {
        currentUser = { email: email, role: 'admin' };
        localStorage.setItem('logged_in_user', JSON.stringify(currentUser));
        document.getElementById('userDisplayName').innerText = 'Admin User';
        showApp();
        initApp();
    } else if (email === 'staff@autotire.com' && pass === 'staff123') {
        currentUser = { email: email, role: 'staff' };
        localStorage.setItem('logged_in_user', JSON.stringify(currentUser));
        document.getElementById('userDisplayName').innerText = 'Cashier';
        showApp();
        initApp();
    } else {
        errorEl.innerText = "Invalid email or password! Try admin@autotire.com / admin123";
        errorEl.classList.remove('hidden');
    }
}

function logout() {
    currentUser = null;
    localStorage.removeItem('logged_in_user');
    showAuth();
}

function showAuth() {
    document.getElementById('appScreen').classList.add('hidden');
    document.getElementById('authScreen').classList.remove('hidden');
}

function showApp() {
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('appScreen').classList.remove('hidden');
    
    // Hide settings for non-admins
    if (currentUser && currentUser.role !== 'admin') {
        document.getElementById('navSettings').classList.add('hidden');
    } else {
        document.getElementById('navSettings').classList.remove('hidden');
    }
}

async function initApp() {
    if (!window.isOfflineMode && window.db) {
        await migrateDataToFirebase();
        setupFirebaseListeners();
    } else {
        // Fallback to local offline mode
        loadSettings();
        loadInventoryData();
        renderPOSItems();
        navigateTo('pos');
        checkSystemAlerts();
    }
}

// --- FIREBASE SYNC & MIGRATION ---
async function setupFirebaseListeners() {
    // Listen to Settings
    window.db.collection('settings').doc('shop').onSnapshot(doc => {
        if (doc.exists) {
            settings = doc.data();
            document.getElementById('shopNameDisplay').innerText = settings.name || 'AutoEdge';
            if (document.getElementById('view-settings').classList.contains('hidden') === false) loadSettingsToForm();
        }
    });

    // Listen to Inventory
    window.db.collection('tire_inventory').onSnapshot(snap => {
        inventory = snap.docs.map(doc => doc.data());
        if (document.getElementById('view-inventory').classList.contains('hidden') === false) loadInventory();
        if (document.getElementById('view-pos').classList.contains('hidden') === false) renderPOSItems();
        checkSystemAlerts(); // Re-check alerts when inventory changes
    });

    // Listen to Sales
    window.db.collection('tire_sales').onSnapshot(snap => {
        // For reporting, we might want to keep sales in memory. In a huge app, don't do this.
        window.allSales = snap.docs.map(doc => doc.data());
        if (document.getElementById('view-reports').classList.contains('hidden') === false) loadReports();
    });

    // Listen to Credits
    window.db.collection('tire_credits').onSnapshot(snap => {
        window.allCredits = snap.docs.map(doc => doc.data());
        if (document.getElementById('view-creditbook').classList.contains('hidden') === false) loadCreditBook('Pending');
        checkSystemAlerts();
    });
    
    // Initial UI Setup
    navigateTo('pos');
}

async function migrateDataToFirebase() {
    // Check if migration is already done
    const isMigrated = localStorage.getItem('firebase_migrated');
    if (isMigrated === 'true') return;

    try {
        console.log("Migrating local data to Firebase...");
        const batch = window.db.batch();

        // Migrate Settings
        const localSettings = JSON.parse(localStorage.getItem('shop_settings') || '{}');
        if (Object.keys(localSettings).length > 0) {
            batch.set(window.db.collection('settings').doc('shop'), localSettings);
        }

        // Migrate Inventory
        const localInv = JSON.parse(localStorage.getItem('tire_inventory') || '[]');
        localInv.forEach(item => {
            batch.set(window.db.collection('tire_inventory').doc(item.id), item);
        });

        // Migrate Sales
        const localSales = JSON.parse(localStorage.getItem('tire_sales') || '[]');
        localSales.forEach(sale => {
            batch.set(window.db.collection('tire_sales').doc(sale.id), sale);
        });

        // Migrate Credits
        const localCredits = JSON.parse(localStorage.getItem('tire_credits') || '[]');
        localCredits.forEach(credit => {
            batch.set(window.db.collection('tire_credits').doc(credit.id), credit);
        });

        await batch.commit();
        localStorage.setItem('firebase_migrated', 'true');
        console.log("Migration complete!");
    } catch (e) {
        console.error("Migration failed:", e);
        alert("⚠️ අන්තර්ජාල දත්ත ගබඩාව (Firebase) සම්බන්ධ වීමේ දෝෂයක්! \nඔයා Firestore Database එක Create කරලා 'Test Mode' දැම්මේ නැත්නම් දත්ත Upload වෙන්නේ නෑ. \nError: " + e.message);
    }
}

function checkSystemAlerts() {
    if (hasShownLowStockWarning) return;
    
    let hasAlerts = false;

    // 1. Check Low Stock
    const lowStockItems = inventory.filter(i => i.stock < 3);
    if (lowStockItems.length > 0) {
        document.getElementById('alertLowStockSection').classList.remove('hidden');
        const tbody = document.getElementById('alertLowStockBody');
        tbody.innerHTML = '';
        lowStockItems.forEach(item => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${item.category || 'New Tire'}</td>
                <td>${item.brand} - ${item.size}</td>
                <td style="text-align: right; color: var(--danger); font-weight: bold;">${item.stock}</td>
            `;
            tbody.appendChild(tr);
        });
        hasAlerts = true;
    }

    // 2. Check Upcoming Dues
    const credits = (!window.isOfflineMode) ? (window.allCredits || []) : (getLocalDB('tire_credits') || []);
    const today = new Date();
    today.setHours(0,0,0,0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const upcomingDues = credits.filter(c => {
        if(c.status === 'Settled') return false;
        const due = new Date(c.dueDate);
        due.setHours(0,0,0,0);
        // Due is tomorrow, today, or earlier (overdue)
        return due <= tomorrow;
    });

    if (upcomingDues.length > 0) {
        document.getElementById('alertDuesSection').classList.remove('hidden');
        const tbody = document.getElementById('alertDuesBody');
        tbody.innerHTML = '';
        upcomingDues.forEach(c => {
            const due = new Date(c.dueDate);
            due.setHours(0,0,0,0);
            const isOverdue = due < today;
            const style = isOverdue ? 'color: var(--danger); font-weight: bold;' : 'color: #b45309;';
            const dateStr = due.toLocaleDateString();

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${c.customerName}</td>
                <td>${c.type}</td>
                <td style="${style}">${dateStr} ${isOverdue ? '(Overdue)' : ''}</td>
                <td style="text-align: right; font-weight: bold;">Rs ${c.balance.toFixed(2)}</td>
            `;
            tbody.appendChild(tr);
        });
        hasAlerts = true;
    }

    if (hasAlerts) {
        showModal('systemAlertModal');
        hasShownLowStockWarning = true;
    }
}

// Clock
function updateClock() {
    const now = new Date();
    document.getElementById('realtimeClock').innerText = now.toLocaleTimeString();
}

// Modal Utilities
function showModal(id) {
    document.getElementById(id).classList.add('active');
}
function hideModal(id) {
    document.getElementById(id).classList.remove('active');
}

// --- DATABASE FUNCTIONS (MOCK) ---
function getLocalDB(key) {
    return JSON.parse(localStorage.getItem(key) || '[]');
}
function setLocalDB(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
}

// --- SETTINGS ---
function loadSettings() {
    settings = JSON.parse(localStorage.getItem('shop_settings') || '{}');
    document.getElementById('shopNameDisplay').innerText = settings.name || 'AutoEdge';
}

function loadSettingsToForm() {
    document.getElementById('settingName').value = settings.name || '';
    document.getElementById('settingAddress').value = settings.address || '';
    document.getElementById('settingPhone').value = settings.phone || '';
    document.getElementById('settingMessage').value = settings.message || '';
}

function saveSettings(e) {
    e.preventDefault();
    settings = {
        name: document.getElementById('settingName').value,
        address: document.getElementById('settingAddress').value,
        phone: document.getElementById('settingPhone').value,
        message: document.getElementById('settingMessage').value
    };
    
    if (!window.isOfflineMode) {
        window.db.collection('settings').doc('shop').set(settings);
    } else {
        localStorage.setItem('shop_settings', JSON.stringify(settings));
        document.getElementById('shopNameDisplay').innerText = settings.name;
    }
    
    alert("Settings saved successfully! (සැකසුම් සුරැකිණි)");
}

// --- INVENTORY ---
function loadInventoryData() {
    inventory = getLocalDB('tire_inventory') || [];
}

function loadInventory() {
    const searchTerm = document.getElementById('inventorySearch').value.toLowerCase();
    const tbody = document.getElementById('inventoryTableBody');
    tbody.innerHTML = '';

    inventory.forEach(item => {
        if (item.brand.toLowerCase().includes(searchTerm) || item.size.toLowerCase().includes(searchTerm)) {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><span style="font-size: 12px; padding: 2px 6px; background: rgba(59, 130, 246, 0.2); border-radius: 4px;">${item.category || 'New Tire'}</span></td>
                <td>${item.brand}</td>
                <td><strong>${item.size}</strong></td>
                <td>${item.pattern || '-'}</td>
                <td>Rs ${parseFloat(item.price).toFixed(2)}</td>
                <td>${item.defaultDiscount || 0}%</td>
                <td>
                    <span class="badge ${item.stock <= 4 ? 'low-stock' : 'in-stock'}">
                        ${item.stock}
                    </span>
                </td>
                <td>
                    <button class="btn" style="padding: 6px 12px; font-size: 14px;" onclick="editInventoryItem('${item.id}')">
                        <i class="fa-solid fa-pen"></i> Edit
                    </button>
                    <button class="btn btn-danger" style="padding: 6px 12px; font-size: 14px;" onclick="deleteInventoryItem('${item.id}')">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        }
    });
}

function saveInventoryItem(e) {
    e.preventDefault();
    const id = document.getElementById('invId').value;
    const item = {
        category: document.getElementById('invCategory').value,
        brand: document.getElementById('invBrand').value,
        size: document.getElementById('invSize').value,
        pattern: document.getElementById('invPattern').value,
        price: parseFloat(document.getElementById('invPrice').value),
        stock: parseInt(document.getElementById('invStock').value),
        defaultDiscount: parseFloat(document.getElementById('invDiscount').value) || 0
    };

    if (id) {
        // Update
        item.id = id;
        if (!window.isOfflineMode) {
            window.db.collection('tire_inventory').doc(id).set(item);
        } else {
            const index = inventory.findIndex(i => i.id === id);
            if(index > -1) inventory[index] = item;
            setLocalDB('tire_inventory', inventory);
        }
    } else {
        // Create
        item.id = Date.now().toString();
        if (!window.isOfflineMode) {
            window.db.collection('tire_inventory').doc(item.id).set(item);
        } else {
            inventory.push(item);
            setLocalDB('tire_inventory', inventory);
        }
    }

    hideModal('inventoryModal');
    document.getElementById('inventoryForm').reset();
    document.getElementById('invId').value = '';
    
    if (window.isOfflineMode) {
        loadInventory();
        renderPOSItems();
    }
}

function editInventoryItem(id) {
    const item = inventory.find(i => i.id === id);
    if (!item) return;
    
    document.getElementById('invId').value = item.id;
    document.getElementById('invCategory').value = item.category || 'New Tire';
    document.getElementById('invBrand').value = item.brand;
    document.getElementById('invSize').value = item.size;
    document.getElementById('invPattern').value = item.pattern;
    document.getElementById('invPrice').value = item.price;
    document.getElementById('invStock').value = item.stock;
    document.getElementById('invDiscount').value = item.defaultDiscount || 0;
    
    document.getElementById('modalTitle').innerText = "Edit Item (අයිතමය වෙනස් කරන්න)";
    showModal('inventoryModal');
}

function deleteInventoryItem(id) {
    if(confirm("Are you sure you want to delete this item?")) {
        if (!window.isOfflineMode) {
            window.db.collection('tire_inventory').doc(id).delete();
        } else {
            inventory = inventory.filter(i => i.id !== id);
            setLocalDB('tire_inventory', inventory);
            loadInventory();
            renderPOSItems();
        }
    }
}

// --- POS SYSTEM ---
function renderPOSItems() {
    const searchTerm = document.getElementById('posSearch') ? document.getElementById('posSearch').value.toLowerCase() : '';
    const categoryFilter = document.getElementById('posCategoryFilter') ? document.getElementById('posCategoryFilter').value : 'All';
    const grid = document.getElementById('posItemGrid');
    if(!grid) return;
    grid.innerHTML = '';

    inventory.forEach(item => {
        const itemCategory = item.category || 'New Tire';
        if (categoryFilter !== 'All' && itemCategory !== categoryFilter) return;

        if (item.brand.toLowerCase().includes(searchTerm) || item.size.toLowerCase().includes(searchTerm)) {
            const div = document.createElement('div');
            div.className = 'tire-card';
            div.onclick = () => addToCart(item);
            div.innerHTML = `
                <div style="font-size: 11px; padding: 2px 4px; background: rgba(59, 130, 246, 0.2); border-radius: 4px; display: inline-block; margin-bottom: 4px;">${itemCategory}</div>
                <div style="font-size: 12px; color: var(--text-muted);">${item.brand}</div>
                <div style="font-weight: bold; font-size: 18px; margin: 4px 0;">${item.size}</div>
                <div style="color: var(--success);">Rs ${item.price}</div>
                <div style="font-size: 12px; margin-top: 8px;">Stock: <span style="color: ${item.stock <= 4 ? 'var(--danger)' : 'inherit'}">${item.stock}</span></div>
            `;
            grid.appendChild(div);
        }
    });
}

function filterPOSItems() {
    renderPOSItems();
}

function addToCart(item) {
    if (item.stock <= 0) {
        alert("Out of stock!");
        return;
    }

    const existing = cart.find(i => i.id === item.id);
    if (existing) {
        if (existing.qty >= item.stock) {
            alert("Cannot add more than available stock!");
            return;
        }
        existing.qty++;
    } else {
        cart.push({ ...item, qty: 1, discountPercent: item.defaultDiscount || 0 });
    }
    renderCart();
}

function removeFromCart(id) {
    cart = cart.filter(i => i.id !== id);
    renderCart();
}

function updateCartQty(id, qty) {
    const item = cart.find(i => i.id === id);
    const stockItem = inventory.find(i => i.id === id);
    
    if (qty > stockItem.stock) {
        alert("Not enough stock available!");
        return;
    }
    if (qty <= 0) {
        removeFromCart(id);
        return;
    }
    
    item.qty = parseInt(qty);
    renderCart();
}

function updateItemDiscount(id, discount) {
    const item = cart.find(i => i.id === id);
    if(item) {
        item.discountPercent = parseFloat(discount) || 0;
        renderCart();
    }
}

function renderCart() {
    const container = document.getElementById('cartItems');
    container.innerHTML = '';
    
    let grossSubtotal = 0;
    let systemDiscountTotal = 0;

    cart.forEach(item => {
        const itemGross = item.price * item.qty;
        grossSubtotal += itemGross;
        const discountAmt = item.price * ((item.discountPercent || 0) / 100);
        systemDiscountTotal += discountAmt * item.qty;
        
        const div = document.createElement('div');
        div.className = 'cart-item';
        div.innerHTML = `
            <div>
                <div style="font-weight: bold;">${item.size}</div>
                <div style="font-size: 12px; color: var(--text-muted);">${item.brand} - Rs ${item.price}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
                <input type="number" value="${item.discountPercent || 0}" min="0" max="100" style="width: 50px; padding: 4px;" title="Discount %" onchange="updateItemDiscount('${item.id}', this.value)"> %
                <input type="number" value="${item.qty}" min="1" max="${item.stock}" style="width: 50px; padding: 4px;" title="Qty" onchange="updateCartQty('${item.id}', this.value)">
                <button class="btn btn-danger" style="padding: 4px 8px;" onclick="removeFromCart('${item.id}')"><i class="fa-solid fa-xmark"></i></button>
            </div>
        `;
        container.appendChild(div);
    });

    document.getElementById('cartSubtotal').innerText = `Rs ${grossSubtotal.toFixed(2)}`;
    document.getElementById('cartSystemDiscount').innerText = `- Rs ${systemDiscountTotal.toFixed(2)}`;
    updateCartTotals(grossSubtotal, systemDiscountTotal);
}

function updateCartTotals(gross = null, sysDisc = null) {
    if (gross === null) {
        gross = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
        sysDisc = cart.reduce((sum, item) => sum + ((item.price * ((item.discountPercent || 0)/100)) * item.qty), 0);
    }
    const billDiscount = parseFloat(document.getElementById('cartDiscount').value) || 0;
    const serviceCharge = parseFloat(document.getElementById('serviceCharge').value) || 0;
    
    document.getElementById('cartServiceChargeDisplay').innerText = `Rs ${serviceCharge.toFixed(2)}`;
    
    const total = gross - sysDisc - billDiscount + serviceCharge;
    document.getElementById('cartTotal').innerText = `Rs ${total.toFixed(2)}`;
}

function togglePaymentFields() {
    const method = document.getElementById('paymentMethod').value;
    document.getElementById('creditFields').classList.add('hidden');
    document.getElementById('checkFields').classList.add('hidden');
    if (method === 'Credit') {
        document.getElementById('creditFields').classList.remove('hidden');
    } else if (method === 'Check') {
        document.getElementById('checkFields').classList.remove('hidden');
    }
}

function completeSale() {
    if (cart.length === 0) {
        alert("Cart is empty!");
        return;
    }

    const grossTotal = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const systemDiscount = cart.reduce((sum, item) => sum + ((item.price * ((item.discountPercent || 0)/100)) * item.qty), 0);
    const billDiscount = parseFloat(document.getElementById('cartDiscount').value) || 0;
    const serviceCharge = parseFloat(document.getElementById('serviceCharge').value) || 0;
    const total = grossTotal - systemDiscount - billDiscount + serviceCharge;

    const customerName = document.getElementById('customerName').value || 'Cash Customer';
    const customerPhone = document.getElementById('customerPhone').value || '-';

    const paymentMethod = document.getElementById('paymentMethod').value;
    
    // Validate Payment Data
    let dueDate = null;
    let checkDetails = '';
    if (paymentMethod === 'Credit') {
        dueDate = document.getElementById('creditDueDate').value;
        if (!dueDate) return alert('කරුණාකර ගෙවීමට නියමිත දිනය (Due Date) ඇතුලත් කරන්න!');
    } else if (paymentMethod === 'Check') {
        dueDate = document.getElementById('checkDate').value;
        if (!dueDate) return alert('කරුණාකර චෙක්පතේ දිනය (Realize Date) ඇතුලත් කරන්න!');
        checkDetails = `${document.getElementById('checkBank').value} | ${document.getElementById('checkNumber').value} | ${document.getElementById('checkAccount').value}`;
    }

    const sale = {
        id: 'INV-' + Date.now(),
        date: new Date().toISOString(),
        customerName,
        customerPhone,
        items: cart,
        grossTotal,
        systemDiscount,
        billDiscount,
        serviceCharge,
        total,
        paymentMethod,
        cashier: currentUser.email
    };

    // Save Sale
    if (!window.isOfflineMode) {
        window.db.collection('tire_sales').doc(sale.id).set(sale);
    } else {
        const sales = getLocalDB('tire_sales') || [];
        sales.push(sale);
        setLocalDB('tire_sales', sales);
    }

    // Save to Credit Book if not Cash
    if (paymentMethod !== 'Cash') {
        const creditEntry = {
            id: 'CRED-' + Date.now(),
            saleId: sale.id,
            date: sale.date,
            customerName: sale.customerName,
            customerPhone: sale.customerPhone,
            type: paymentMethod,
            details: paymentMethod === 'Check' ? checkDetails : 'Credit Bill',
            dueDate: dueDate,
            totalAmount: sale.total,
            balance: sale.total,
            status: 'Pending',
            payments: []
        };
        if (!window.isOfflineMode) {
            window.db.collection('tire_credits').doc(creditEntry.id).set(creditEntry);
        } else {
            const credits = getLocalDB('tire_credits') || [];
            credits.push(creditEntry);
            setLocalDB('tire_credits', credits);
        }
    }

    // Update Stock
    cart.forEach(cartItem => {
        const index = inventory.findIndex(i => i.id === cartItem.id);
        if (index > -1) {
            inventory[index].stock -= cartItem.qty;
            if (!window.isOfflineMode) {
                window.db.collection('tire_inventory').doc(cartItem.id).update({
                    stock: inventory[index].stock
                });
            }
        }
    });
    
    if (window.isOfflineMode) {
        setLocalDB('tire_inventory', inventory);
    }

    // Clear Cart & Generate Bill
    cart = [];
    document.getElementById('cartDiscount').value = "0";
    document.getElementById('serviceCharge').value = "";
    document.getElementById('customerName').value = "";
    document.getElementById('customerPhone').value = "";
    document.getElementById('paymentMethod').value = "Cash";
    document.getElementById('creditDueDate').value = "";
    document.getElementById('checkNumber').value = "";
    document.getElementById('checkBank').value = "";
    document.getElementById('checkAccount').value = "";
    document.getElementById('checkDate').value = "";
    togglePaymentFields();
    renderCart();
    renderPOSItems();
    
    // Print Bill (Basic Browser Print)
    printBill(sale);
}

function printBill(sale) {
    const printWindow = window.open('', '', 'height=600,width=400');
    let itemsHtml = '';
    sale.items.forEach(item => {
        const itemDiscText = item.discountPercent ? ` (-${item.discountPercent}%)` : '';
        const catText = item.category && item.category !== 'New Tire' ? ` [${item.category}]` : '';
        itemsHtml += `<tr>
            <td style="padding: 4px 0;">${item.size} (${item.brand})${catText}${itemDiscText}</td>
            <td style="text-align: right;">${item.qty}</td>
            <td style="text-align: right;">Rs ${(item.price * item.qty).toFixed(2)}</td>
        </tr>`;
    });

    const html = `
        <html>
        <head>
            <title>Invoice - ${sale.id}</title>
            <style>
                body { font-family: monospace; padding: 20px; color: #000; }
                h2 { text-align: center; margin: 0; }
                p { text-align: center; font-size: 12px; margin-top: 5px; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 14px; }
                th { border-bottom: 1px dashed #000; padding-bottom: 5px; text-align: left; }
                .totals { margin-top: 20px; border-top: 1px dashed #000; padding-top: 10px; text-align: right; font-size: 14px;}
            </style>
        </head>
        <body>
            <div style="text-align: center; margin-bottom: 10px;">
                <img src="C:/Users/Ruwan/.gemini/antigravity/brain/3f6f6d86-b1d2-4d9a-99ef-3c6c7483341e/tire_shop_logo_1778931177717.png" style="width: 80px; height: 80px; filter: grayscale(100%);">
            </div>
            <h2>${settings.name || 'AutoEdge Tires'}</h2>
            <p>${settings.address || ''}<br>${settings.phone || ''}</p>
            <hr style="border-top: 1px dashed #000;">
            <p style="text-align: left;">Invoice: ${sale.id}<br>Date: ${new Date(sale.date).toLocaleString()}<br>Cashier: ${sale.cashier}</p>
            <p style="text-align: left; font-weight: bold; margin-top: 10px;">Customer: ${sale.customerName}<br>Phone: ${sale.customerPhone}<br>Pay Mode: ${sale.paymentMethod || 'Cash'}</p>
            
            <table>
                <thead>
                    <tr>
                        <th>Item</th>
                        <th style="text-align: right;">Qty</th>
                        <th style="text-align: right;">Amount</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsHtml}
                </tbody>
            </table>
            
            <div class="totals">
                <div>Gross Total: Rs ${sale.grossTotal.toFixed(2)}</div>
                <div>System Discount: - Rs ${sale.systemDiscount.toFixed(2)}</div>
                <div>Bill Discount: - Rs ${sale.billDiscount.toFixed(2)}</div>
                ${sale.serviceCharge > 0 ? `<div>Service Charge: Rs ${sale.serviceCharge.toFixed(2)}</div>` : ''}
                <div style="font-weight: bold; font-size: 16px; margin-top: 10px;">Net Total: Rs ${sale.total.toFixed(2)}</div>
            </div>
            
            <p style="margin-top: 40px;">${settings.message || 'Thank you!'}</p>
        </body>
        </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.print();
}

// --- REPORTS ---
function loadReports() {
    const sales = (!window.isOfflineMode) ? (window.allSales || []) : (getLocalDB('tire_sales') || []);
    const today = new Date().toDateString();
    
    let todayTotal = 0;
    let monthTotal = 0;
    
    // Sort sales newest first
    sales.sort((a, b) => new Date(b.date) - new Date(a.date));

    sales.forEach(sale => {
        const saleDate = new Date(sale.date);
        if (saleDate.toDateString() === today) todayTotal += sale.total;
        if (saleDate.getMonth() === new Date().getMonth() && saleDate.getFullYear() === new Date().getFullYear()) monthTotal += sale.total;
    });

    document.getElementById('todaySales').innerText = `Rs ${todayTotal.toFixed(2)}`;
    document.getElementById('monthSales').innerText = `Rs ${monthTotal.toFixed(2)}`;
    
    const lowStock = inventory.filter(i => i.stock <= 4).length;
    document.getElementById('lowStockCount').innerText = lowStock;

    // Reset filter display
    document.getElementById('reportTitle').innerText = "මෑතකාලීන බිල්පත් (Recent Sales)";
    document.getElementById('filteredTotalDisplay').innerText = "";
    
    currentReportSales = sales.slice(0, 20);
    renderSalesTable(currentReportSales);
}

function renderSalesTable(salesArray) {
    const tbody = document.getElementById('salesTableBody');
    tbody.innerHTML = '';
    salesArray.forEach(sale => {
        const saleDate = new Date(sale.date);
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${saleDate.toLocaleString()}</td>
            <td>${sale.id}</td>
            <td><strong style="color: var(--success)">Rs ${sale.total.toFixed(2)}</strong></td>
            <td>${sale.cashier.split('@')[0]}</td>
        `;
        tbody.appendChild(tr);
    });
}

function generateReport() {
    const startInput = document.getElementById('reportStart').value;
    const endInput = document.getElementById('reportEnd').value;
    
    if (!startInput || !endInput) {
        alert("කරුණාකර ආරම්භක සහ අවසන් දිනයන් තෝරන්න! (Please select both start and end dates)");
        return;
    }

    const startDate = new Date(startInput);
    const endDate = new Date(endInput);
    
    const sales = (!window.isOfflineMode) ? (window.allSales || []) : (getLocalDB('tire_sales') || []);
    const filteredSales = sales.filter(sale => {
        const saleDate = new Date(sale.date);
        return saleDate >= startDate && saleDate <= endDate;
    });
    
    filteredSales.sort((a, b) => new Date(b.date) - new Date(a.date));
    const filteredTotal = filteredSales.reduce((sum, sale) => sum + sale.total, 0);
    
    document.getElementById('reportTitle').innerText = "පෙරහන් කල වාර්තාව (Filtered Report)";
    document.getElementById('filteredTotalDisplay').innerText = `Total: Rs ${filteredTotal.toFixed(2)}`;
    
    currentReportSales = filteredSales;
    renderSalesTable(filteredSales);
}

function clearReportFilter() {
    document.getElementById('reportStart').value = "";
    document.getElementById('reportEnd').value = "";
    loadReports();
}

function printReport() {
    if (!currentReportSales || currentReportSales.length === 0) {
        alert("වාර්තා මුද්‍රණය කිරීමට කිසිදු දත්තයක් නොමැත!");
        return;
    }

    const title = document.getElementById('reportTitle').innerText;
    let totalSales = currentReportSales.reduce((sum, sale) => sum + sale.total, 0);

    const printWindow = window.open('', '', 'height=800,width=800');
    let rowsHtml = '';
    currentReportSales.forEach(sale => {
        rowsHtml += `<tr>
            <td style="padding: 8px; border-bottom: 1px solid #ddd;">${new Date(sale.date).toLocaleString()}</td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd;">${sale.id}</td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd;">${sale.cashier.split('@')[0]}</td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right;">Rs ${sale.total.toFixed(2)}</td>
        </tr>`;
    });

    const html = `
        <html>
        <head>
            <title>${title}</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; }
                h2, h3 { text-align: center; margin: 0; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 14px; }
                th { background: #f4f4f4; padding: 10px; text-align: left; border-bottom: 2px solid #333; }
                .totals { margin-top: 20px; text-align: right; font-size: 18px; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>${settings.name || 'AutoEdge Tires'} - Sales Report</h2>
            <h3>${title}</h3>
            <p style="text-align: right;">Generated: ${new Date().toLocaleString()}</p>
            
            <table>
                <thead>
                    <tr>
                        <th>Date & Time</th>
                        <th>Invoice #</th>
                        <th>Cashier</th>
                        <th style="text-align: right;">Total Amount</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
            
            <div class="totals">
                Total Revenue: Rs ${totalSales.toFixed(2)}
            </div>
        </body>
        </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.print();
}

function printInventory() {
    if (!inventory || inventory.length === 0) {
        alert("තොගයේ කිසිදු දත්තයක් නොමැත!");
        return;
    }

    const printWindow = window.open('', '', 'height=800,width=800');
    let rowsHtml = '';
    let totalStockValue = 0;
    let totalItems = 0;

    const searchTerm = document.getElementById('inventorySearch').value.toLowerCase();
    const itemsToPrint = inventory.filter(item => 
        item.brand.toLowerCase().includes(searchTerm) || item.size.toLowerCase().includes(searchTerm)
    );

    itemsToPrint.sort((a, b) => {
        if(a.brand === b.brand) return a.size.localeCompare(b.size);
        return a.brand.localeCompare(b.brand);
    });

    itemsToPrint.forEach(item => {
        const itemValue = item.price * item.stock;
        totalStockValue += itemValue;
        totalItems += item.stock;
        
        const isLowStock = item.stock <= 4;
        const stockStyle = isLowStock ? 'color: red; font-weight: bold;' : '';
        const lowStockMarker = isLowStock ? ' (Low)' : '';

        rowsHtml += `<tr>
            <td style="padding: 8px; border-bottom: 1px solid #ddd;">${item.category || 'New Tire'}</td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd;">${item.brand}</td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd;"><strong>${item.size}</strong></td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd;">${item.pattern || '-'}</td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right;">Rs ${item.price.toFixed(2)}</td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right; ${stockStyle}">${item.stock}${lowStockMarker}</td>
            <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right;">Rs ${itemValue.toFixed(2)}</td>
        </tr>`;
    });

    const html = `
        <html>
        <head>
            <title>Current Stock Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; }
                h2, h3 { text-align: center; margin: 0; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 14px; }
                th { background: #f4f4f4; padding: 10px; text-align: left; border-bottom: 2px solid #333; }
                .totals { margin-top: 20px; font-size: 16px; display: flex; justify-content: space-between; border-top: 2px solid #333; padding-top: 10px;}
            </style>
        </head>
        <body>
            <h2>${settings.name || 'AutoEdge Tires'} - Inventory / Stock Report</h2>
            <h3>${searchTerm ? 'Filtered Stock' : 'Full Stock'}</h3>
            <p style="text-align: right;">Generated: ${new Date().toLocaleString()}</p>
            
            <table>
                <thead>
                    <tr>
                        <th>Category</th>
                        <th>Brand</th>
                        <th>Size</th>
                        <th>Pattern</th>
                        <th style="text-align: right;">Selling Price</th>
                        <th style="text-align: right;">Qty in Stock</th>
                        <th style="text-align: right;">Total Value</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
            
            <div class="totals">
                <div><strong>Total Tires in Stock:</strong> ${totalItems}</div>
                <div><strong>Estimated Stock Value:</strong> Rs ${totalStockValue.toFixed(2)}</div>
            </div>
        </body>
        </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.print();
}

// --- CREDIT BOOK ---
function loadCreditBook(statusFilter = 'Pending') {
    const credits = (!window.isOfflineMode) ? (window.allCredits || []) : (getLocalDB('tire_credits') || []);
    const tbody = document.getElementById('creditBookTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    document.getElementById('creditTitle').innerText = statusFilter === 'Pending' ? 'ගෙවීමට ඇති ණය සහ චෙක්පත් (Pending Dues)' : 'පියවූ ණය සහ චෙක්පත් (Settled Dues)';

    const filtered = credits.filter(c => c.status === statusFilter);
    filtered.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

    filtered.forEach(c => {
        const tr = document.createElement('tr');
        const due = new Date(c.dueDate);
        due.setHours(0,0,0,0);
        const today = new Date();
        today.setHours(0,0,0,0);
        const isOverdue = statusFilter === 'Pending' && due < today;
        const dueStyle = isOverdue ? 'color: var(--danger); font-weight: bold;' : '';

        tr.innerHTML = `
            <td>${new Date(c.date).toLocaleDateString()}</td>
            <td>${c.customerName}<br><small>${c.customerPhone}</small></td>
            <td>${c.saleId}</td>
            <td><span class="badge ${c.type === 'Credit' ? 'in-stock' : 'low-stock'}">${c.type}</span></td>
            <td style="font-size: 12px;">${c.details}</td>
            <td style="${dueStyle}">${due.toLocaleDateString()}</td>
            <td style="text-align: right;">Rs ${c.totalAmount.toFixed(2)}</td>
            <td style="text-align: right; font-weight: bold;">Rs ${c.balance.toFixed(2)}</td>
            <td>
                ${statusFilter === 'Pending' ? `
                    <button class="btn btn-primary" style="padding: 4px 8px; font-size: 12px; margin-bottom: 4px;" onclick="openPaymentModal('${c.id}')">Add Pay</button>
                    <button class="btn" style="padding: 4px 8px; font-size: 12px; margin-bottom: 4px;" onclick="showPaymentHistory('${c.id}')">History</button>
                    <button class="btn btn-success" style="padding: 4px 8px; font-size: 12px;" onclick="markSettled('${c.id}')">Settle</button>
                ` : `
                    <button class="btn" style="padding: 4px 8px; font-size: 12px;" onclick="showPaymentHistory('${c.id}')">History</button>
                `}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function openPaymentModal(id) {
    const credits = (!window.isOfflineMode) ? (window.allCredits || []) : (getLocalDB('tire_credits') || []);
    const c = credits.find(x => x.id === id);
    if (!c) return;

    document.getElementById('payCreditId').value = c.id;
    document.getElementById('payCustomer').innerText = c.customerName;
    document.getElementById('payBalance').innerText = c.balance.toFixed(2);
    document.getElementById('payAmount').value = c.balance.toFixed(2);
    document.getElementById('payAmount').max = c.balance;
    
    showModal('paymentModal');
}

function savePayment(e) {
    e.preventDefault();
    const id = document.getElementById('payCreditId').value;
    const amount = parseFloat(document.getElementById('payAmount').value);
    
    const credits = (!window.isOfflineMode) ? (window.allCredits || []) : (getLocalDB('tire_credits') || []);
    const index = credits.findIndex(x => x.id === id);
    if (index > -1) {
        if (!credits[index].payments) credits[index].payments = [];
        
        credits[index].payments.push({
            date: new Date().toISOString(),
            amount: amount
        });

        credits[index].balance -= amount;
        if (credits[index].balance <= 0) {
            credits[index].balance = 0;
            credits[index].status = 'Settled';
        }
        
        if (!window.isOfflineMode) {
            window.db.collection('tire_credits').doc(id).set(credits[index]);
            hideModal('paymentModal');
            alert('Payment saved successfully! (ගෙවීම සාර්ථකයි)');
        } else {
            setLocalDB('tire_credits', credits);
            hideModal('paymentModal');
            loadCreditBook('Pending');
            alert('Payment saved successfully! (ගෙවීම සාර්ථකයි)');
        }
    }
}

function markSettled(id) {
    if (confirm("Are you sure you want to mark this as fully settled? (මෙය සම්පූර්ණයෙන් පියවූ ලෙස සලකුණු කරන්නද?)")) {
        const credits = (!window.isOfflineMode) ? (window.allCredits || []) : (getLocalDB('tire_credits') || []);
        const index = credits.findIndex(x => x.id === id);
        if (index > -1) {
            if (!credits[index].payments) credits[index].payments = [];
            
            if (credits[index].balance > 0) {
                credits[index].payments.push({
                    date: new Date().toISOString(),
                    amount: credits[index].balance
                });
            }

            credits[index].balance = 0;
            credits[index].status = 'Settled';
            
            if (!window.isOfflineMode) {
                window.db.collection('tire_credits').doc(id).set(credits[index]);
            } else {
                setLocalDB('tire_credits', credits);
                loadCreditBook('Pending');
            }
        }
    }
}

function showPaymentHistory(id) {
    const credits = (!window.isOfflineMode) ? (window.allCredits || []) : (getLocalDB('tire_credits') || []);
    const c = credits.find(x => x.id === id);
    if (!c) return;

    document.getElementById('historyCustomer').innerText = c.customerName;
    document.getElementById('historyInvoice').innerText = c.saleId;
    
    const tbody = document.getElementById('paymentHistoryBody');
    tbody.innerHTML = '';
    
    const payments = c.payments || [];
    if (payments.length === 0) {
        tbody.innerHTML = '<tr><td colspan="2" style="text-align: center; color: var(--text-muted);">No payments recorded yet.</td></tr>';
    } else {
        payments.forEach(p => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${new Date(p.date).toLocaleString()}</td>
                <td style="text-align: right; color: var(--success); font-weight: bold;">Rs ${p.amount.toFixed(2)}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    showModal('paymentHistoryModal');
}
