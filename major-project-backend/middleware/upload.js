const multer = require('multer');

const storage = multer.memoryStorage();

const allowedMimeTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

const fileFilter = (req, file, cb) => {
    if (allowedMimeTypes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error('Invalid file type. Allowed: JPEG, PNG, WebP'));
    }
};

// M11: Verify actual file magic bytes rather than trusting client-supplied mimetype
const hasValidImageMagicBytes = (buf) => {
    if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
    // JPEG: FF D8 FF
    if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return true;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47 &&
        buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A
    ) return true;
    // WebP: RIFF....WEBP
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true;
    return false;
};

const upload = multer({
    storage,
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024, files: 1 } // 5MB max for MRI images; 1 file max
});

// Converts multer errors into 400 JSON and validates image magic bytes
upload.handleSingle = (field = 'file') => (req, res, next) =>
    upload.single(field)(req, res, (err) => {
        if (err) {
            const msg = err.code === 'LIMIT_FILE_SIZE'
                ? 'Image too large. Max size is 5MB.'
                : err.message;
            return res.status(400).json({ error: msg, message: msg });
        }
        if (req.file && !hasValidImageMagicBytes(req.file.buffer)) {
            const msg = 'Invalid or unsupported image file content.';
            return res.status(400).json({ error: msg, message: msg });
        }
        return next();
    });

module.exports = upload;
