const jwt = require('jsonwebtoken');
const { config } = require('../config');
const User = require('../models/User');
const Session = require('../models/Session');

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const adminAuth = async (req, res, next) => {
    try {
        // Get token from Authorization header first, or fall back to httpOnly cookie — no query-string
        const bearerToken = req.headers.authorization?.startsWith('Bearer ')
            ? req.headers.authorization.slice(7).trim()
            : null;
        const token = bearerToken || req.cookies?.token;

        if (!token || typeof token !== 'string') {
            return res.status(401).json({ error: 'Authentication required' });
        }

        // H4: CSRF check for cookie-authenticated state-changing requests
        if (!bearerToken && STATE_CHANGING_METHODS.has(req.method)) {
            if (req.headers['x-requested-with'] !== 'XMLHttpRequest') {
                return res.status(403).json({ error: 'Forbidden: CSRF check failed' });
            }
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
        if (user.status && user.status !== 'active') {
            return res.status(403).json({ error: 'Account is not active' });
        }

        // Throttle session lastActive DB writes to at most once every 5 minutes
        if (!session.lastActive || Date.now() - new Date(session.lastActive).getTime() > 5 * 60 * 1000) {
            Session.updateOne({ _id: session._id }, { $set: { lastActive: new Date() } }).catch(() => {});
        }

        req.user = user;
        req.session = session;
        next();
    } catch (error) {
        console.error('Admin auth error:', error);
        res.status(500).json({ error: 'Server error' });
    }
};

module.exports = adminAuth;
