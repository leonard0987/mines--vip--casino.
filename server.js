const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const dbFile = path.join(__dirname, 'users.json');
let users = {};
if (fs.existsSync(dbFile)) {
    try { users = JSON.parse(fs.readFileSync(dbFile, 'utf8')); } catch (e) { users = {}; }
}

function saveUsers() {
    fs.writeFileSync(dbFile, JSON.stringify(users, null, 2));
}

// Viwango vya kubadilisha sarafu kutoka USD (Base Currency = USD)
const rates = {
    USD: 1,
    TZS: 2650,
    KES: 130,
    UGX: 3700,
    NGN: 1600,
    EUR: 0.92
};

let activeGames = {};
let transactions = []; // Historia ya Deposit na Withdraw
let houseEdge = 0.95;
let totalHouseProfitUSD = 0;

// 1. Register & Login
app.post('/api/register', (req, res) => {
    const username = (req.body.username || "").trim().toLowerCase();
    const password = (req.body.password || "").trim();
    const currency = req.body.currency || "USD";

    if (!username || !password) return res.json({ success: false, message: "Enter username and password." });
    if (users[username]) return res.json({ success: false, message: "Username already exists!" });

    // Salio linahifadhiwa kwa USD ($5.00 Welcome Bonus) kisha linabadilishwa kulingana na nchi
    users[username] = { username, password, balanceUSD: 5.00, currency };
    saveUsers();
    res.json({ success: true, username, currency, message: "Account created! Welcome bonus added." });
});

app.post('/api/login', (req, res) => {
    const username = (req.body.username || "").trim().toLowerCase();
    const password = (req.body.password || "").trim();
    const user = users[username];

    if (!user || user.password !== password) return res.json({ success: false, message: "Wrong username or password!" });
    res.json({ success: true, username: user.username, currency: user.currency || "USD" });
});

// 2. Badilisha Sarafu na Angalia Salio
app.post('/api/currency', (req, res) => {
    const { userId, currency } = req.body;
    if (users[userId] && rates[currency]) {
        users[userId].currency = currency;
        saveUsers();
        res.json({ success: true, currency });
    } else {
        res.status(400).json({ error: "Invalid currency" });
    }
});

app.get('/api/balance/:userId', (req, res) => {
    const user = users[req.params.userId];
    if (!user) return res.json({ balance: 0, currency: "USD", rate: 1 });
    const curr = user.currency || "USD";
    const rate = rates[curr] || 1;
    res.json({
        balance: Number((user.balanceUSD * rate).toFixed(2)),
        currency: curr,
        rate
    });
});

// 3. Deposit (Mitandao yote: M-Pesa, Mixx/Tigo, Airtel, Halopesa, Card/Crypto)
app.post('/api/deposit', (req, res) => {
    const { userId, amount, method, phone } = req.body;
    const user = users[userId];
    const amt = Number(amount);

    if (!user || isNaN(amt) || amt <= 0) return res.json({ success: false, message: "Invalid amount." });

    const rate = rates[user.currency || "USD"] || 1;
    const amountInUSD = amt / rate;
    user.balanceUSD = Number((user.balanceUSD + amountInUSD).toFixed(4));
    saveUsers();

    transactions.unshift({ type: "DEPOSIT", user: userId, amount: `${amt} ${user.currency}`, method, phone, status: "COMPLETED", time: new Date().toLocaleTimeString() });
    res.json({ success: true, message: `Deposit of ${amt} ${user.currency} via ${method} (${phone}) successful!` });
});

// 4. Withdraw Money
app.post('/api/withdraw', (req, res) => {
    const { userId, amount, method, phone } = req.body;
    const user = users[userId];
    const amt = Number(amount);

    if (!user || isNaN(amt) || amt <= 0) return res.json({ success: false, message: "Invalid amount." });

    const rate = rates[user.currency || "USD"] || 1;
    const localBalance = user.balanceUSD * rate;

    if (amt > localBalance) return res.json({ success: false, message: "Insufficient balance!" });

    const amountInUSD = amt / rate;
    user.balanceUSD = Number((user.balanceUSD - amountInUSD).toFixed(4));
    saveUsers();

    transactions.unshift({ type: "WITHDRAW", user: userId, amount: `${amt} ${user.currency}`, method, phone, status: "PENDING/SENT", time: new Date().toLocaleTimeString() });
    res.json({ success: true, message: `Withdrawal of ${amt} ${user.currency} to ${method} (${phone}) processed!` });
});

// 5. Game Logic
app.post('/api/start', (req, res) => {
    const { userId, betAmount, minesCount } = req.body;
    const user = users[userId];
    const bet = Number(betAmount);
    const mines = Number(minesCount);

    if (!user) return res.status(400).json({ error: "Please login again." });
    const rate = rates[user.currency || "USD"] || 1;
    const localBalance = user.balanceUSD * rate;

    if (isNaN(bet) || bet <= 0 || localBalance < bet) return res.status(400).json({ error: "Insufficient balance!" });
    if (isNaN(mines) || mines < 1 || mines > 24) return res.status(400).json({ error: "Mines must be 1 - 24." });

    const betUSD = bet / rate;
    user.balanceUSD = Number((user.balanceUSD - betUSD).toFixed(4));
    saveUsers();

    let grid = Array(25).fill(0);
    let placed = 0;
    while (placed < mines) {
        let rand = Math.floor(Math.random() * 25);
        if (grid[rand] === 0) { grid[rand] = 1; placed++; }
    }

    activeGames[userId] = { grid, betLocal: bet, betUSD, rate, minesCount: mines, revealed: [], multiplier: 1.0, active: true };
    res.json({ message: "Started!", balance: Number((user.balanceUSD * rate).toFixed(2)) });
});

app.post('/api/click', (req, res) => {
    const { userId, index } = req.body;
    const game = activeGames[userId];

    if (!game || !game.active) return res.status(400).json({ error: "No active game." });
    if (game.revealed.includes(index)) return res.status(400).json({ error: "Tile already open." });

    if (game.grid[index] === 1) {
        game.active = false;
        totalHouseProfitUSD = Number((totalHouseProfitUSD + game.betUSD).toFixed(2));
        return res.json({ status: "BOOM", grid: game.grid });
    }

    game.revealed.push(index);
    const remainingTiles = 25 - game.revealed.length + 1;
    const safeTiles = remainingTiles - game.minesCount;

    game.multiplier = Number((game.multiplier * (remainingTiles / safeTiles) * houseEdge).toFixed(2));
    const currentWin = Number((game.betLocal * game.multiplier).toFixed(2));

    res.json({ status: "SAFE", multiplier: game.multiplier, currentWin });
});

app.post('/api/cashout', (req, res) => {
    const { userId } = req.body;
    const game = activeGames[userId];
    const user = users[userId];

    if (!game || !game.active || game.revealed.length === 0 || !user) return res.status(400).json({ error: "Cannot cashout." });

    const winLocal = Number((game.betLocal * game.multiplier).toFixed(2));
    const winUSD = winLocal / game.rate;
    game.active = false;

    totalHouseProfitUSD = Number((totalHouseProfitUSD - (winUSD - game.betUSD)).toFixed(2));
    user.balanceUSD = Number((user.balanceUSD + winUSD).toFixed(4));
    saveUsers();

    res.json({ status: "CASHOUT", winAmount: winLocal, balance: Number((user.balanceUSD * game.rate).toFixed(2)), grid: game.grid });
});

// 6. Admin Endpoints
app.get('/api/admin/stats', (req, res) => {
    res.json({ totalHouseProfitUSD, houseEdge, users, transactions });
});

app.post('/api/admin/settings', (req, res) => {
    const newEdge = Number(req.body.newEdge);
    if (newEdge >= 0.50 && newEdge <= 0.99) {
        houseEdge = newEdge;
        res.json({ success: true, houseEdge });
    } else {
        res.status(400).json({ error: "RTP must be 0.50 - 0.99" });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Mines Global Server running on port ${PORT}`));
