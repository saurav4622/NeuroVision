require('dotenv').config();
const mongoose = require('mongoose');

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error(
        'FATAL: JWT_SECRET env var is missing or shorter than 32 characters. ' +
        'Set a strong secret before starting the server.'
    );
}

const config = {
    MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/Alzheimers_Database',
    PORT: process.env.PORT || 5000,
    JWT_SECRET: jwtSecret,
    // Connection options are now defaults in modern Mongoose
    DB_OPTIONS: {}
};

module.exports = {
  config,
};
