// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyC5RcenyONXocjuABpBWtqyPwfEgY0AUvs",
    authDomain: "ai-pos-system-b0fbd.firebaseapp.com",
    projectId: "ai-pos-system-b0fbd",
    storageBucket: "ai-pos-system-b0fbd.firebasestorage.app",
    messagingSenderId: "448510930508",
    appId: "1:448510930508:web:64f398f286649337b04ee9"
};

// Global DB Object
window.db = null;
window.isOfflineMode = false;

try {
    if (firebaseConfig.apiKey !== "YOUR_API_KEY") {
        // Initialize Firebase if real config is provided
        firebase.initializeApp(firebaseConfig);
        
        // Enable Offline Persistence for Firestore
        firebase.firestore().enablePersistence()
          .catch((err) => {
              if (err.code == 'failed-precondition') {
                  console.warn("Multiple tabs open, persistence can only be enabled in one tab at a a time.");
              } else if (err.code == 'unimplemented') {
                  console.warn("The current browser does not support all of the features required to enable persistence");
              }
          });
          
        window.db = firebase.firestore();
        window.auth = firebase.auth();
        window.isOfflineMode = false;
        console.log("Firebase initialized successfully with offline persistence.");
    } else {
        console.warn("Running in Local Offline Mode. Add Firebase config to sync online.");
        setupLocalMockDB();
    }
} catch (error) {
    console.error("Firebase init error:", error);
    setupLocalMockDB();
}

// --- LOCAL MOCK DB (When Firebase is not configured) ---
// This ensures the app works beautifully right out of the box!
function setupLocalMockDB() {
    // Initialize default data if empty
    if (!localStorage.getItem('tire_inventory')) {
        localStorage.setItem('tire_inventory', JSON.stringify([
            { id: '1', brand: 'Dunlop', size: '195/65R15', pattern: 'SP Sport', price: 18500, stock: 12 },
            { id: '2', brand: 'Michelin', size: '205/55R16', pattern: 'Primacy 4', price: 24000, stock: 8 },
            { id: '3', brand: 'CEAT', size: '155/70R13', pattern: 'Milaze', price: 11000, stock: 4 }
        ]));
    }
    if (!localStorage.getItem('shop_settings')) {
        localStorage.setItem('shop_settings', JSON.stringify({
            name: 'AutoEdge Tires',
            address: '123 Main Street, Colombo',
            phone: '011-2345678',
            message: 'Thank you for your business! Drive safely.'
        }));
    }
    if (!localStorage.getItem('tire_sales')) {
        localStorage.setItem('tire_sales', JSON.stringify([]));
    }
}
