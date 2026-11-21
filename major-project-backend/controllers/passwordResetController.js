const User = require('../models/User');
const Session = require('../models/Session');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const emailService = require('../utils/emailService');

const generateResetToken = () => {
    return crypto.randomBytes(32).toString('hex');
};

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const buildResetLink = (token) =>
    `${(process.env.FRONTEND_URL || '').replace(/\/+$/, '')}/reset-password?token=${token}`;
const PASSWORD_RE = /(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/;

exports.verifyUser = async (req, res) => {
    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        const emailConfirm = String(req.body.emailConfirm || '').trim().toLowerCase();
        const { dateOfBirth } = req.body;

        if (!email || email !== emailConfirm) {
            return res.status(400).json({ error: 'Email addresses do not match' });
        }

        await new Promise(resolve => setTimeout(resolve, 500));

        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ error: 'Invalid verification details' });
        }

        if (user.role === 'patient' && user.patientInfo?.dateOfBirth) {
            const provided = new Date(dateOfBirth);
            if (isNaN(provided.getTime()) ||
                user.patientInfo.dateOfBirth.toISOString().slice(0, 10) !== provided.toISOString().slice(0, 10)) {
                return res.status(400).json({ error: 'Invalid verification details' });
            }
        }

        const token = generateResetToken();
        user.resetToken = sha256(token);
        user.resetTokenExpiry = new Date(Date.now() + 10 * 60 * 1000);
        await user.save();

        await emailService.sendPasswordResetEmail(
            user.email, user.name, buildResetLink(token), user.patientInfo?.serial, 10
        );

        res.json({ status: 'success', verified: true, message: 'Recovery email sent to your address.' });
    } catch (error) {
        console.error('User verification error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.requestPasswordReset = async (req, res) => {
    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        if (!email) return res.status(400).json({ error: 'Email is required' });

        const generic = {
            status: 'success',
            message: 'If an account exists for that email, a reset link has been sent.'
        };

        const user = await User.findOne({ email });
        if (!user) return res.json(generic);

        const token = generateResetToken();
        user.resetToken = sha256(token);
        user.resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000);
        await user.save();

        const link = buildResetLink(token);
        try {
            await emailService.sendPasswordResetEmail(user.email, user.name, link, user.patientInfo?.serial, 60);
        } catch (mailErr) {
            console.error('Reset email failed:', mailErr.message);
            if (process.env.NODE_ENV !== 'development') {
                return res.status(502).json({ error: 'Could not send the reset email. Please try again shortly.' });
            }
        }

        if (process.env.NODE_ENV === 'development') {
            generic.resetToken = token;
            generic.resetLink = link;
        }
        res.json(generic);
    } catch (error) {
        console.error('Password reset request error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

exports.resetPassword = async (req, res) => {
    try {
        const { token, newPassword } = req.body;

        if (typeof token !== 'string' || !token) {
            return res.status(400).json({ error: 'Invalid or expired reset token' });
        }
        if (typeof newPassword !== 'string' || newPassword.length < 8 || !PASSWORD_RE.test(newPassword)) {
            return res.status(400).json({ error: 'Password must be 8+ characters with uppercase, lowercase and a number' });
        }

        const user = await User.findOne({
            resetToken: sha256(token),
            resetTokenExpiry: { $gt: new Date() }
        });
        if (!user) {
            return res.status(400).json({ error: 'Invalid or expired reset token' });
        }

        user.password = await bcrypt.hash(newPassword, 10);
        user.resetToken = undefined;
        user.resetTokenExpiry = undefined;
        await user.save();

        await Session.updateMany({ userId: user._id }, { isValid: false });

        res.json({ message: 'Password successfully reset' });
    } catch (error) {
        console.error('Password reset error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};
