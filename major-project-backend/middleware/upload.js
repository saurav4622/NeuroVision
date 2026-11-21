const multer = require('multer');

const storage = multer.memoryStorage();

const allowedMimeTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/bmp', 'image/webp'];

const fileFilter = (req, file, cb) => {
    if (allowedMimeTypes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error(`Invalid file type. Allowed: ${allowedMimeTypes.join(', ')}`));
    }
};

const upload = multer({
    storage,
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024, files: 1 } // 10MB for MRI images; 1 file max
});

// Converts multer errors into 400 JSON using the existing `error` key.
upload.handleSingle = (field = 'file') => (req, res, next) =>
  upload.single(field)(req, res, (err) => {
    if (!err) return next();
    const msg = err.code === 'LIMIT_FILE_SIZE'
      ? 'Image too large. Max size is 10MB.'
      : err.message;
    return res.status(400).json({ error: msg, message: msg });
  });

module.exports = upload;
