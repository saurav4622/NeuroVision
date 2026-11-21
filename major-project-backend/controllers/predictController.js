const predict = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No image file provided' });
        }

        // 1. Convert the image to base64
        const imageData = req.file.buffer.toString('base64');
        console.log('Image data received. Forwarding to Hugging Face AI Server...');

        // 2. The direct API URL to my new 16GB RAM Hugging Face Server
        const hfApiUrl = 'https://saurav4622-neurovision-ai.hf.space/predict';

        // 3. Send the image to Hugging Face (abort before the frontend's 30s axios timeout)
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 25000);
        let response, result;
        try {
            response = await fetch(hfApiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: imageData }),
                signal: controller.signal
            });

            // 4. Handle upstream errors. Return 502, not HF's status, so a 401/403
            // from HF can't trigger the frontend's "log in again" redirect.
            if (!response.ok) {
                const errorText = await response.text();
                console.error('Hugging Face AI Server Error:', errorText);
                return res.status(502).json({
                    error: 'AI Server Error',
                    message: 'AI Server Error',
                    details: errorText,
                    upstreamStatus: response.status
                });
            }

            // 5. Success: shape unchanged
            result = await response.json();
        } finally {
            clearTimeout(timer);
        }
        console.log('SUCCESS! Prediction received from Hugging Face:', result);
        res.status(200).json(result);

    } catch (error) {
        if (error.name === 'AbortError') {
            return res.status(504).json({
                error: 'AI server timed out. Please try again.',
                message: 'AI server timed out. Please try again.'
            });
        }
        console.error('Error during prediction routing:', error);
        res.status(500).json({
            error: 'Internal server error while contacting AI',
            message: 'Internal server error while contacting AI',
            details: error.message
        });
    }
};

module.exports = {
    predict
};