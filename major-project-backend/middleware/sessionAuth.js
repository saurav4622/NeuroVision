const jwt = require('jsonwebtoken');
const Session = require('../models/Session');
const User = require('../models/User');
const { config } = require('../config');

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const sessionAuth = async (req, res, next) => {
    try {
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

        // Verify JWT
        const decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });

        // Check if session exists and is valid
        const session = await Session.findOne({ 
            token,
            isValid: true
        });

        if (!session) {
            return res.status(401).json({ error: 'Session expired or invalid' });
        }

        // H5: Ensure user still exists and is active
        const user = await User.findById(decoded.userId).select('role status');
        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }
        if (user.status && user.status !== 'active') {
            return res.status(403).json({ error: 'Account is not active' });
        }

        // Throttle session lastActive DB writes to at most once every 5 minutes
        if (!session.lastActive || Date.now() - new Date(session.lastActive).getTime() > 5 * 60 * 1000) {
            Session.updateOne({ _id: session._id }, { $set: { lastActive: new Date() } }).catch(() => {});
        }

        // Add user info to request
        req.user = decoded;
        req.session = session;
        next();
    } catch (err) {
        if (err.name === 'JsonWebTokenError') {
            return res.status(401).json({ error: 'Invalid token' });
        }
        if (err.name === 'TokenExpiredError') {
            return res.status(401).json({ error: 'Token expired' });
        }
        res.status(500).json({ error: 'Internal server error' });
    }
};

module.exports = sessionAuth;
