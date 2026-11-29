// M4: Single shared password strength validator (8-72 chars, upper, lower, digit, special)
const validatePasswordStrength = (password) => {
    if (typeof password !== 'string') {
        return { valid: false, error: 'Password must be a string' };
    }
    if (password.length < 8) {
        return { valid: false, error: 'Password must be at least 8 characters long' };
    }
    if (password.length > 72) {
        return { valid: false, error: 'Password must not exceed 72 characters' };
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
        return {
            valid: false,
            error: 'Password must contain at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character'
        };
    }
    return { valid: true };
};

const validateResetRequest = (req, res, next) => {
    const { email, emailConfirm, dateOfBirth } = req.body;

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
        return res.status(400).json({ error: 'Invalid email format' });
    }

    // Validate email confirmation
    if (email !== emailConfirm) {
        return res.status(400).json({ error: 'Email addresses do not match' });
    }

    // Validate date of birth if provided
    if (dateOfBirth) {
        const dobDate = new Date(dateOfBirth);
        const currentDate = new Date();
        if (isNaN(dobDate) || dobDate > currentDate) {
            return res.status(400).json({ error: 'Invalid date of birth' });
        }
    }

    next();
};

const validatePasswordReset = (req, res, next) => {
    const { token, newPassword } = req.body;

    if (!token) {
        return res.status(400).json({ error: 'Reset token is required' });
    }

    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
        return res.status(400).json({ error: pwCheck.error });
    }

    next();
};

module.exports = {
    validatePasswordStrength,
    validateResetRequest,
    validatePasswordReset
};
