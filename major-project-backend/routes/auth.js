const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { loginLimiter, authLimiter } = require('../middleware/rateLimit');
const { 
    signup, 
    login, 
    logout, 
    validateSession, 
    verifyEmail, 
    resendOTP,
    devLogin,
    googleAuth
} = require('../controllers/authController');

// Rate limiter for signup route: max 5 requests per hour per IP
const signupLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: process.env.NODE_ENV === 'development' ? 1000 : 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many signup attempts from this IP, please try again after an hour' }
});

// Rate limiter for verify-email route: max 5 requests per hour per IP
const verifyEmailLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: process.env.NODE_ENV === 'development' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many verification attempts from this IP, please try again after an hour' }
});

router.post('/signup', authLimiter, signupLimiter, signup);
router.post('/login', authLimiter, loginLimiter, login);
router.post('/logout', logout);
router.get('/validate-session', validateSession);
router.post('/verify-email', authLimiter, verifyEmailLimiter, verifyEmail);
router.post('/resend-otp', authLimiter, resendOTP);

console.log('NODE_ENV:', JSON.stringify(process.env.NODE_ENV));
if (process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_BYPASS === 'true') {
    router.post('/dev-login', devLogin);
}
router.post('/google', authLimiter, loginLimiter, googleAuth);

module.exports = router;
