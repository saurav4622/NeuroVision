const jwt = require('jsonwebtoken');
const { config } = require('../config');
const User = require('../models/User');
const Session = require('../models/Session');

const adminAuth = async (req, res, next) => {
    try {
        // Get token from Authorization header or httpOnly cookie only — no query-string
        let token = req.cookies?.token
            ?? (req.headers.authorization?.startsWith('Bearer ')
                ? req.headers.authorization.slice(7)
                : req.headers.authorization || null);

        if (typeof token !== 'string' || !token) {
            return res.status(401).json({ error: 'Authentication required' });
        }

        // Verify JWT (HS256 only)
        let decoded;
        try {
            decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
        } catch (jwtError) {
            console.error('Admin JWT verification failed:', jwtError.message);
            return res.status(401).json({ error: 'Invalid or expired token' });
        }

        // Validate session in DB
        const session = await Session.findOne({ token, isValid: true });
        if (!session) {
            return res.status(401).json({ error: 'Session expired or invalid' });
        }

        // Load user and confirm admin role from DB (not just from JWT claim)
        const user = await User.findById(decoded.userId);
        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }
        if (user.role !== 'admin') {
            return res.status(403).json({ error: 'Access denied' });
        }

        session.lastActive = new Date();
        await session.save();

        req.user = user;
        req.session = session;
        next();
    } catch (error) {
        console.error('Admin auth error:', error);
        res.status(500).json({ error: 'Server error' });
    }
};

module.exports = adminAuth;
