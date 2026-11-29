const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const PendingUser = require('../models/PendingUser');
const Session = require('../models/Session');
const { config } = require('../config');
const { validatePasswordStrength } = require('../middleware/validation');

function generatePatientSerial() {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `PAT-${date}-${rand}`;
}

const emailService = require('../utils/emailService');

// Shared session issuer used by login, verifyEmail, devLogin, googleAuth, dev signup
const issueSession = async (req, res, user, message, statusCode = 200, extra = {}) => {
    try {
        user.lastActive = new Date();
        await user.save();

        const token = jwt.sign(
            { userId: user._id, role: user.role, jwtid: crypto.randomUUID() },
            config.JWT_SECRET,
            { expiresIn: '24h' }
        );

        const session = new Session({
            userId: user._id,
            token,
            deviceInfo: req.headers['user-agent']
        });
        await session.save();

        res.cookie('token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
            maxAge: 24 * 60 * 60 * 1000
        });

        return res.status(statusCode).json({
            message,
            user: user.toObject(),
            sessionId: session._id,
            token,
            ...extra
        });
    } catch (err) {
        console.error('issueSession error:', err);
        if (!res.headersSent) {
            return res.status(500).json({ error: 'Internal server error during login' });
        }
    }
};

function maskEmail(email) {
    if (!email) return '';
    const [name, domain] = email.split('@');
    const maskedName = name.length <= 2 ? name[0] + '*' : name[0] + '***' + name.slice(-1);
    const [d1, d2] = (domain || '').split('.');
    const maskedDomain = d1 ? d1[0] + '***' + (d1.slice(-1) || '') : '';
    return `${maskedName}@${maskedDomain}.${d2 || ''}`;
}

exports.signup = async (req, res) => {
    try {
        const { name, password, patientInfo } = req.body;
        const email = String(req.body.email || '').trim().toLowerCase();
        const rawRole = req.body.role;
        const role = ['patient', 'doctor'].includes(rawRole) ? rawRole : 'patient';

        if (!email || !password || !name) {
            return res.status(400).json({ success: false, error: "Please provide all required fields" });
        }

        const pwCheck = validatePasswordStrength(password);
        if (!pwCheck.valid) {
            return res.status(400).json({ success: false, error: pwCheck.error });
        }

        let patientInfoToSave = patientInfo;
        if (role === 'patient') {
            if (!patientInfo || !patientInfo.dateOfBirth) {
                return res.status(400).json({ error: 'Date of birth is required for patients.' });
            }
            patientInfoToSave = { ...patientInfo, serial: generatePatientSerial() };
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(409).json({
                success: false,
                error: "Email already registered",
                message: "An account with this email already exists. Please login instead or use a different email."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const emailConfigured = Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_USER);

        // In local dev without email credentials, auto-verify and issue a real session
        if (process.env.NODE_ENV === 'development' && !emailConfigured) {
            await PendingUser.deleteOne({ email });
            let newUser;
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    newUser = new User({
                        name,
                        email,
                        password: hashedPassword,
                        role,
                        isEmailVerified: true,
                        ...(patientInfoToSave && { patientInfo: patientInfoToSave })
                    });
                    await newUser.save();
                    break;
                } catch (saveErr) {
                    if (saveErr.code === 11000 && saveErr.keyPattern?.['patientInfo.serial'] && attempt < 2) {
                        patientInfoToSave = { ...patientInfoToSave, serial: generatePatientSerial() };
                        continue;
                    }
                    throw saveErr;
                }
            }
            return issueSession(
                req,
                res,
                newUser,
                'Account created and verified (development mode).',
                201,
                { success: true, autoVerified: true }
            );
        }

        const otp = emailService.generateOTP();

        await PendingUser.findOneAndReplace(
            { email },
            {
                name,
                email,
                password: hashedPassword,
                otp,
                role,
                ...(patientInfoToSave && { patientInfo: patientInfoToSave }),
                createdAt: new Date()
            },
            { upsert: true, new: true }
        );

        try {
            await emailService.sendOTPEmail(email, name, otp);
        } catch (emailError) {
            console.error('Email sending failed:', emailError.message);
            await PendingUser.deleteOne({ email });
            return res.status(500).json({
                success: false,
                error: "Email service is not configured properly. User registration requires email verification."
            });
        }

        return res.status(200).json({
            success: true,
            message: "OTP sent to your email. Please verify to complete registration."
        });
    } catch (err) {
        console.error('Signup error:', err.message);
        res.status(500).json({ success: false, error: "Internal server error" });
    }
};

exports.verifyEmail = async (req, res) => {
    try {
        const { email, otp } = req.body;

        if (!email || !otp) {
            return res.status(400).json({ error: 'Missing required fields: email or otp' });
        }

        const pendingUser = await PendingUser.findOne({ email: email.toLowerCase() });
        if (!pendingUser) {
            return res.status(400).json({ error: 'No pending registration found for this email.' });
        }

        if (String(pendingUser.otp) !== String(otp).trim()) {
            return res.status(400).json({ error: 'Invalid OTP.' });
        }

        const { name, password, role, patientInfo } = pendingUser;
        const newUser = new User({
            name,
            email: email.toLowerCase(),
            password,
            isEmailVerified: true,
            role,
            patientInfo
        });
        try {
            await newUser.save();
        } catch (e) {
            if (e.code === 11000 && e.keyPattern?.['patientInfo.serial']) {
                // Serial collision — retry with a new one
                newUser.patientInfo = { ...newUser.patientInfo, serial: generatePatientSerial() };
                await newUser.save();
            } else if (e.code === 11000) {
                await PendingUser.deleteOne({ _id: pendingUser._id });
                return res.status(409).json({ error: 'An account with this email already exists.' });
            } else {
                throw e;
            }
        }
        await PendingUser.deleteOne({ _id: pendingUser._id });

        const token = jwt.sign(
            { userId: newUser._id, role: newUser.role },
            config.JWT_SECRET,
            { expiresIn: '24h' }
        );
        
        const session = new Session({
            userId: newUser._id,
            token,
            deviceInfo: req.headers['user-agent']
        });
        await session.save();
        
        const userResponse = newUser.toObject();
        delete userResponse.password;
        delete userResponse.emailVerificationOTP;
        delete userResponse.otpExpiry;
        
        newUser.lastActive = new Date();
        await newUser.save();
        
        res.cookie('token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
            maxAge: 24 * 60 * 60 * 1000
        });
        res.status(200).json({
            message: "Email verified successfully",
            user: userResponse,
            sessionId: session._id,
            token: token
        });
        
    } catch (error) {
        console.error('verifyEmail error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.resendOTP = async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: 'Email is required' });
        
        const pendingUser = await PendingUser.findOne({ email: email.toLowerCase() });
        if (!pendingUser) return res.status(400).json({ error: 'No pending registration found.' });
        
        const otp = emailService.generateOTP();
        pendingUser.otp = otp;
        pendingUser.createdAt = new Date();
        await pendingUser.save();
        
        await emailService.sendOTPEmail(pendingUser.email, pendingUser.name, otp);
        res.status(200).json({ message: 'OTP has been resent to your email' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.login = async (req, res) => {
    try {
        const { email, password, role } = req.body || {};

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }
        
        const normalizedEmail = email.toLowerCase();
        
        const pendingUser = await PendingUser.findOne({ email: normalizedEmail }).exec();
        if (pendingUser) {
            return res.status(401).json({
                error: "Email not verified",
                requiresVerification: true,
                email: pendingUser.email,
                userId: pendingUser._id
            });
        }

        const foundUser = await User.findOne({ email: normalizedEmail }).exec();
        
        if (!foundUser) {
            return res.status(401).json({ success: false, error: "Invalid email or password" });
        }

        if (role && foundUser.role.toLowerCase() !== role.toLowerCase()) {
            return res.status(403).json({ 
                error: role === 'admin'
                    ? "Access Denied - Administrative privileges required"
                    : `Invalid credentials for ${role} access`
            });
        }

        const validPassword = await bcrypt.compare(password, foundUser.password);
        if (!validPassword) {
            return res.status(401).json({ error: "Invalid email or password" });
        }

        if (foundUser.status && foundUser.status !== 'active') {
            return res.status(403).json({ error: 'Account is not active. Please contact support.' });
        }
        
        if (!foundUser.isEmailVerified) {
            const otp = emailService.generateOTP();
            const otpExpiry = new Date();
            otpExpiry.setMinutes(otpExpiry.getMinutes() + 15);
            
            foundUser.emailVerificationOTP = otp;
            foundUser.otpExpiry = otpExpiry;
            await foundUser.save();
            
            await emailService.sendOTPEmail(email, foundUser.name, otp);
            
            return res.status(401).json({
                error: "Email not verified",
                requiresVerification: true,
                email: foundUser.email
            });
        }

        foundUser.lastActive = new Date();
        await foundUser.save();

        const token = jwt.sign(
            { userId: foundUser._id, role: foundUser.role },
            config.JWT_SECRET,
            { expiresIn: '24h' }
        );

        const session = new Session({
            userId: foundUser._id,
            token,
            deviceInfo: req.headers['user-agent']
        });
        await session.save();

        const userResponse = foundUser.toObject();
        delete userResponse.password;

        res.cookie('token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
            maxAge: 24 * 60 * 60 * 1000
        });
        
        res.json({
            message: "Login successful",
            user: userResponse,
            sessionId: session._id,
            token: token
        });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.logout = async (req, res) => {
    try {
        const token = req.cookies?.token ?? (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
        if (typeof token !== 'string' || !token) {
            return res.status(400).json({ error: 'Invalid token' });
        }
        await Session.findOneAndUpdate({ token }, { isValid: false });
        res.clearCookie('token');
        res.json({ message: 'Logged out successfully' });
    } catch (err) {
        console.error('Logout error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.validateSession = async (req, res) => {
    try {
        const token = req.cookies?.token ?? (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
        if (typeof token !== 'string' || !token) {
            return res.status(401).json({ error: 'Invalid token' });
        }
        const decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
        const session = await Session.findOne({ token, isValid: true });

        if (!session) {
            return res.status(401).json({ error: 'Session expired or invalid' });
        }

        const user = await User.findById(decoded.userId).select('-password');

        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }

        session.lastActive = new Date();
        await session.save();

        res.json({ valid: true, user, sessionId: session._id });
    } catch (err) {
        if (err.name === 'JsonWebTokenError') return res.status(401).json({ error: 'Invalid token' });
        if (err.name === 'TokenExpiredError') return res.status(401).json({ error: 'Token expired' });
        res.status(500).json({ error: err.message });
    }
};

exports.devLogin = async (req, res) => {
    if (process.env.NODE_ENV !== 'development') {
        return res.status(404).json({ error: 'Not found' });
    }
    const ip = req.ip || '';
    const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
    if (!loopback.includes(ip)) {
        return res.status(403).json({ error: 'Dev login only available from loopback' });
    }
    const accessKey = req.body.accessKey || req.headers['x-dev-access-key'] || '';
    const devKey = process.env.DEV_ACCESS_KEY || '';
    if (devKey.length < 16) {
        return res.status(500).json({ error: 'DEV_ACCESS_KEY must be at least 16 characters' });
    }
    // Timing-safe comparison via SHA-256 hashes
    const sha = (s) => crypto.createHash('sha256').update(s).digest();
    if (!crypto.timingSafeEqual(sha(accessKey), sha(devKey))) {
        return res.status(403).json({ error: 'Invalid dev access key' });
    }
    const role = req.body.role;
    if (!['patient', 'doctor', 'admin'].includes(role)) {
        return res.status(400).json({ error: 'role must be patient, doctor, or admin' });
    }
    const email = `dev-${role}@neurovision.local`;
    let user = await User.findOne({ email });
    if (!user) {
        const hashedPw = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
        user = new User({
            name: `Dev ${role.charAt(0).toUpperCase() + role.slice(1)}`,
            email,
            password: hashedPw,
            role,
            isEmailVerified: true,
            ...(role === 'doctor' && { doctorInfo: { isVerified: true } })
        });
        await user.save();
    } else if (role === 'doctor' && !user.doctorInfo?.isVerified) {
        user.doctorInfo = { ...(user.doctorInfo || {}), isVerified: true };
        await user.save();
    }
    return issueSession(req, res, user, `Dev login as ${role}`);
};

exports.googleAuth = async (req, res) => {
    try {
        const { credential, role, intent } = req.body;
        if (!credential) return res.status(400).json({ error: 'Missing Google credential' });

        const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
        let ticket;
        try {
            ticket = await client.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
        } catch (e) {
            return res.status(401).json({ error: 'Invalid Google token' });
        }
        const payload = ticket.getPayload();
        if (!payload.email_verified) {
            return res.status(401).json({ error: 'Google account email is not verified' });
        }
        const { sub: googleId, email, name, picture } = payload;
        const normalizedEmail = email.toLowerCase();

        // Try to find existing user by googleId or email
        let user = await User.findOne({ googleId }) || await User.findOne({ email: normalizedEmail });

        if (user) {
            if (user.status && user.status !== 'active') {
                return res.status(403).json({ error: 'Account is not active. Please contact support.' });
            }
            // Link googleId/picture and mark email verified if not already set
            if (!user.googleId) user.googleId = googleId;
            if (!user.isEmailVerified) user.isEmailVerified = true;
            if (picture && !user.picture) user.picture = picture;
            await user.save();
            return issueSession(req, res, user, 'Login successful');
        }

        // Auto-create new Google user (accepting 'patient' or 'doctor', defaulting to 'patient')
        const newRole = ['patient', 'doctor'].includes(role) ? role : 'patient';
        const patientInfo = req.body.patientInfo || {};

        // Delete any pending registration for this email
        await PendingUser.deleteOne({ email: normalizedEmail });

        const hashedPw = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
        const newPatientInfo = newRole === 'patient'
            ? { ...patientInfo, serial: generatePatientSerial() }
            : undefined;

        user = new User({
            name,
            email: normalizedEmail,
            password: hashedPw,
            role: newRole,
            googleId,
            picture,
            isEmailVerified: true,
            ...(newPatientInfo && { patientInfo: newPatientInfo })
        });
        await user.save();

        return issueSession(req, res, user, 'Account created successfully');
    } catch (error) {
        console.error('Google auth error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};