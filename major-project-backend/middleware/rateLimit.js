const rateLimit = require('express-rate-limit');

const isDev = () => process.env.NODE_ENV === 'development';

// Matches /api/auth/dev-login regardless of trailing slash or query string
const isDevLoginRequest = (req) => {
    const path = req.path.replace(/\/+$/, '').split('?')[0];
    return path === '/dev-login';
};

const resetAttemptLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // limit each IP to 5 requests per windowMs
    message: { error: 'Too many verification attempts, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Login rate limiter to mitigate brute-force attempts
const loginLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, // 10 minutes
    limit: isDev() ? 1000 : 10,
    skip: (req) => isDev() && isDevLoginRequest(req),
    message: { error: 'Too many login attempts, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Auth-route-wide limiter (applied at /api/auth in app.js)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: isDev() ? 1000 : 10,
    skip: (req) => isDev() && isDevLoginRequest(req),
    message: { error: 'Too many authentication attempts. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

module.exports = {
    resetAttemptLimiter,
    loginLimiter,
    authLimiter,
};
