// Local development entry point. On Vercel the app is served by api/index.js
// instead, which is why app creation lives in app.js.
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3001;

createApp().listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
  if (!process.env.NEON_DATA_API_URL) {
    console.warn('WARNING: NEON_DATA_API_URL is not set — contact routes will fail.');
  }
});
