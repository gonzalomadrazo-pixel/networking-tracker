import express from 'express';
import cors from 'cors';
import { contactsRouter } from './routes/contacts.js';
import { firmsRouter } from './routes/firms.js';

export function createApp() {
  const app = express();

  // Behind Vercel's proxy; needed for correct client IPs in logs.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // The frontend is a separate origin, so CORS is required rather than
  // incidental. Origins come from config; "*" is only for local development.
  const allowed = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin/curl requests send no Origin header.
        if (!origin) return callback(null, true);
        if (allowed.length === 0 || allowed.includes(origin)) return callback(null, true);
        callback(new Error(`Origin ${origin} is not allowed.`));
      },
      // Auth travels in the Authorization header, not cookies.
      credentials: false,
    }),
  );

  app.use(express.json({ limit: '64kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'networking-tracker-backend' });
  });

  app.use('/api/contacts', contactsRouter);
  app.use('/api/firms', firmsRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  // Central error handler. Internal details are logged, never returned.
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body must be valid JSON.' });
    }
    const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error('[error]', err);
    res.status(status).json({
      error: status >= 500 ? 'Something went wrong. Please try again.' : err.message,
    });
  });

  return app;
}
