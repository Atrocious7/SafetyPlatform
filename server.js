require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db');
const User = require('./models/User');
const Incident = require('./models/Incident');

const app = express();
app.use(express.json());
app.use(cors());

// Connect to MongoDB
connectDB();

// Serve static files from 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// (Removed in-memory database)

// --- Helper Functions ---
const validateEmail = (email) => {
    // Basic criteria: contains @ and ., no spaces
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(String(email).toLowerCase());
};

// --- API Endpoints ---

// 0. Public config (serves non-secret keys to the frontend)
app.get('/api/config', (req, res) => {
    res.json({ mapsApiKey: process.env.MAPS_API_KEY });
});

// 1. User Registration
app.post('/api/register', async (req, res) => {
    const { name, email, password } = req.body;
    
    if (!name || !email || !password) {
        return res.status(400).json({ error: 'All fields are required' });
    }

    if (!validateEmail(email)) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    try {
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({ error: 'Email already exists' });
        }

        const newUser = await User.create({
            name,
            email,
            password,
            status: 'pending',
            role: 'resident'
        });

        res.status(201).json({ message: 'Registration successful. Pending admin validation.', user: { id: newUser._id, name: newUser.name, status: newUser.status } });
    } catch (error) {
        res.status(500).json({ error: 'Server error during registration' });
    }
});

// 2. User Login
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    
    try {
        const user = await User.findOne({ email, password });
        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        res.json({ message: 'Login successful', user: { id: user._id, name: user.name, email: user.email, status: user.status, role: user.role } });
    } catch (error) {
        res.status(500).json({ error: 'Server error during login' });
    }
});

// 2.5 Get User Status (for sync)
app.get('/api/users/status', async (req, res) => {
    const { email } = req.query;
    if (!email) return res.status(400).json({ error: 'Email required' });

    try {
        const user = await User.findOne({ email });
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json({ status: user.status, role: user.role });
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
});

// 3. Admin - Get Pending Users
app.get('/api/admin/pending-users', async (req, res) => {
    try {
        const pendingUsers = await User.find({ status: 'pending' });
        res.json(pendingUsers);
    } catch (error) {
        res.status(500).json({ error: 'Server error fetching pending users' });
    }
});

// 4. Admin Validate User
app.post('/api/admin/validate', async (req, res) => {
    // In a real app, ensure req is from an admin user
    const { email } = req.body;
    
    try {
        const user = await User.findOneAndUpdate({ email }, { status: 'validated' }, { new: true });
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json({ message: 'User validated successfully', user });
    } catch (error) {
        res.status(500).json({ error: 'Server error validating user' });
    }
});

// 4. Report Incident
app.post('/api/incidents', async (req, res) => {
    const { title, description, type, location, reportedByEmail, coordinates } = req.body;

    try {
        const user = await User.findOne({ email: reportedByEmail });
        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }
        
        if (user.status !== 'validated') {
            return res.status(403).json({ error: 'Only validated residents can report incidents.' });
        }

        if (!title || !description || !type || !location) {
            return res.status(400).json({ error: 'Title, description, type, and location are required' });
        }

        const newIncident = await Incident.create({
            title,
            description,
            type,
            location,
            coordinates: coordinates || { lat: null, lng: null },
            reportedBy: user.name,
            reportedByEmail: user.email,
            status: 'pending',
            adminFeedback: ''
        });

        res.status(201).json({ message: 'Incident reported successfully', incident: newIncident });
    } catch (error) {
        res.status(500).json({ error: 'Server error reporting incident' });
    }
});

// 5. Get My Incidents (by user email)
app.get('/api/incidents/my', async (req, res) => {
    const { email } = req.query;
    if (!email) return res.status(400).json({ error: 'Email required' });
    try {
        const myIncidents = await Incident.find({ reportedByEmail: email }).sort({ timestamp: -1 });
        res.json(myIncidents);
    } catch (error) {
        res.status(500).json({ error: 'Server error fetching my incidents' });
    }
});

// 6. Admin - Update Incident Status & Feedback
app.post('/api/incidents/:id/status', async (req, res) => {
    const id = req.params.id;
    const { status, feedback } = req.body;
    if (!['pending', 'solved'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    
    try {
        const incident = await Incident.findByIdAndUpdate(id, { status, adminFeedback: feedback || '' }, { new: true });
        if (!incident) return res.status(404).json({ error: 'Incident not found' });
        res.json({ message: 'Status updated', incident });
    } catch (error) {
        res.status(500).json({ error: 'Server error updating incident status' });
    }
});

// 7. Get Incidents (with optional filtering)
app.get('/api/incidents', async (req, res) => {
    const { type, location } = req.query;
    
    let query = {};
    if (type && type !== 'all') {
        query.type = new RegExp(`^${type}$`, 'i');
    }
    if (location && location.trim() !== '') {
        query.location = new RegExp(location, 'i');
    }

    try {
        const filteredIncidents = await Incident.find(query).sort({ timestamp: -1 });
        res.json(filteredIncidents);
    } catch (error) {
        res.status(500).json({ error: 'Server error fetching incidents' });
    }
});

// Fallback to index.html for SPA routing (if any)
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Setup Initial Admin user for testing
const seedAdmin = async () => {
    const adminEmail = 'admin@safety.com';
    const existingAdmin = await User.findOne({ email: adminEmail });
    if (!existingAdmin) {
        await User.create({
            name: 'Admin',
            email: adminEmail,
            password: 'admin',
            status: 'validated',
            role: 'admin'
        });
        console.log('Admin user seeded');
    }
};
seedAdmin();

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
