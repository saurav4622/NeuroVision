const SystemConfig = require('../models/SystemConfig');
const Report = require('../models/Report');
const User = require('../models/User');

const predict = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No image file provided' });
        }

        // H3: Respect admin classification toggle
        const sysConfig = await SystemConfig.findOne({ key: 'classificationEnabled' });
        if (sysConfig && sysConfig.value === false) {
            return res.status(503).json({ error: 'Classification service is currently paused by an administrator.' });
        }

        const hfApiUrl = process.env.HF_PREDICT_URL;
        if (!hfApiUrl) {
            console.error('HF_PREDICT_URL is not configured');
            return res.status(500).json({ error: 'AI prediction service is not configured.' });
        }

        // 1. Convert the image to base64
        const imageData = req.file.buffer.toString('base64');

        // 2. Build upstream headers (attach HF_API_SECRET if configured)
        const headers = { 'Content-Type': 'application/json' };
        if (process.env.HF_API_SECRET) {
            headers['X-API-Key'] = process.env.HF_API_SECRET;
        }

        // 3. Send the image to Hugging Face (abort before the frontend's 30s axios timeout)
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 25000);
        let response, result;
        try {
            response = await fetch(hfApiUrl, {
                method: 'POST',
                headers,
                body: JSON.stringify({ image: imageData }),
                signal: controller.signal
            });

            // 4. Handle upstream errors. Return 502, not HF's status, so a 401/403
            // from HF can't trigger the frontend's "log in again" redirect.
            if (!response.ok) {
                const errorText = await response.text();
                console.error('Hugging Face AI Server Error:', response.status, errorText.slice(0, 200));
                return res.status(502).json({
                    error: 'AI Server Error',
                    message: 'AI Server Error'
                });
            }

            result = await response.json();
        } finally {
            clearTimeout(timer);
        }

        // 5. Persist Report in MongoDB if a classification was returned and user is authenticated
        let reportId;
        const prediction = result?.prediction || result?.class || result?.label;
        if (prediction && req.user?.userId) {
            const patientUser = await User.findById(req.user.userId).select('assignedDoctor');
            const confidence = result.confidence ?? result.probability;
            const savedReport = await Report.create({
                patient: req.user.userId,
                doctor: patientUser?.assignedDoctor || undefined,
                classification: prediction,
                classificationDetails: confidence !== undefined ? { confidence } : {},
                image: imageData.slice(0, 100),
                status: 'pending'
            });
            reportId = savedReport._id;
        }

        return res.status(200).json(reportId ? { ...result, reportId } : result);

    } catch (error) {
        if (error.name === 'AbortError') {
            return res.status(504).json({
                error: 'AI server timed out. Please try again.',
                message: 'AI server timed out. Please try again.'
            });
        }
        console.error('Error during prediction routing:', error.message);
        res.status(500).json({
            error: 'Internal server error while contacting AI',
            message: 'Internal server error while contacting AI'
        });
    }
};

module.exports = {
    predict
};
