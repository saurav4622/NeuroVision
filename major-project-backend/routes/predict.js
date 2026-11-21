const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { 
    predict
} = require('../controllers/predictController');
const upload = require('../middleware/upload');
const sessionAuth = require('../middleware/sessionAuth');

const predictLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: process.env.NODE_ENV === 'development' ? 1000 : 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many prediction requests. Please try again later.' }
});

router.post('/', sessionAuth, predictLimiter, upload.handleSingle('file'), predict);

// Add a test endpoint to verify the predict route is registered
router.get('/', (req, res) => {
  res.json({ message: 'Prediction API is working' });
});

module.exports = router;
