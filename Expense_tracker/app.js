const express = require('express');
const admin = require('firebase-admin');
const path = require('path');
const session = require('express-session');

// 1. Initialize Firebase
const serviceAccount = require('./key.json');
if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
}
const db = admin.firestore();

const app = express();

// 2. Middleware & Settings
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));

// 3. Session Setup (Keeps you logged in)
app.use(session({
    secret: 'expense_tracker_secret_key',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 24 * 60 * 60 * 1000 } // Session lasts 24 hours
}));

// --- ROUTES ---

// Root Route
app.get('/', (req, res) => {
    res.redirect('/signup');
});

// Signup Page
app.get('/signup', (req, res) => res.render('signup'));

// Login Page
app.get('/login', (req, res) => res.render('login'));

// Dashboard (Home)
app.get('/home', async (req, res) => {
    // Redirect to login if user isn't in session
    if (!req.session.userEmail) {
        return res.redirect('/login');
    }

    try {
        const email = req.session.userEmail;
        const userDoc = await db.collection('users').doc(email).get();
        const userData = userDoc.data();

        // Check if balance exists to determine if setup is needed
        const setupRequired = !userData.hasOwnProperty('totalBalance');

        // Fetch user's expenses
        const expensesSnapshot = await db.collection('users').doc(email)
            .collection('expenses').orderBy('date', 'desc').get();
        
        const expenses = [];
        expensesSnapshot.forEach(doc => expenses.push(doc.data()));

        res.render('home', { 
            user: userData.name, 
            email: email, 
            setupRequired, 
            userData, 
            expenses 
        });
    } catch (error) {
        res.send("Error loading dashboard: " + error.message);
    }
});

// --- POST ACTIONS ---

// Signup Logic
app.post('/signup', async (req, res) => {
    const { name, email, password } = req.body;
    try {
        await db.collection('users').doc(email).set({
            name, email, password,
            createdAt: new Date()
        });
        res.redirect('/login');
    } catch (e) {
        res.send("Signup Error: " + e.message);
    }
});

// Login Logic
app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const userDoc = await db.collection('users').doc(email).get();
        if (userDoc.exists && userDoc.data().password === password) {
            // SAVE USER TO SESSION
            req.session.userEmail = email;
            res.redirect('/home');
        } else {
            res.send("Invalid email or password. <a href='/login'>Try again</a>");
        }
    } catch (e) {
        res.send("Login Error: " + e.message);
    }
});

// Initial Setup Logic
app.post('/setup', async (req, res) => {
    const { email, balance, income, averageSpend } = req.body;
    try {
        // Use .set with merge: true to avoid "Document Not Found" errors
        await db.collection('users').doc(email).set({
            totalBalance: parseFloat(balance),
            monthlyIncome: parseFloat(income),
            avgSpend: parseFloat(averageSpend) || 0
        }, { merge: true });

        res.redirect('/home');
    } catch (e) {
        res.send("Setup Error: " + e.message);
    }
});

// Add Expense Logic
app.post('/add-expense', async (req, res) => {
    const { email, title, amount } = req.body;
    try {
        const userRef = db.collection('users').doc(email);
        
        // 1. Add expense to sub-collection
        await userRef.collection('expenses').add({
            title,
            amount: parseFloat(amount),
            date: new Date().toISOString()
        });

        // 2. Update the balance
        const userDoc = await userRef.get();
        const currentBalance = userDoc.data().totalBalance || 0;
        await userRef.update({
            totalBalance: currentBalance - parseFloat(amount)
        });

        res.redirect('/home');
    } catch (e) {
        res.send("Expense Error: " + e.message);
    }
});

// Logout
app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`✅ Server running at http://localhost:${PORT}`);
});