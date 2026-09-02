// Vercel serverless entry point. Vercel passes (req, res) straight to the
// Express app, so no adapter is needed.
import { createApp } from '../src/app.js';

export default createApp();
