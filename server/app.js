// Builds the Express app. The databases are passed in, so tests can use fakes.
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { fleetRoutes } from './routes/fleet.js';
import { liveRoutes } from './routes/live.js';
import { tripRoutes } from './routes/trips.js';
import { alertRoutes } from './routes/alerts.js';
import { askRoutes } from './routes/ask.js';

export function createApp({ ch, pg, env = process.env, now = Date.now, limits = true }) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: '20kb' }));

  const limiter = (max) => (limits
    ? rateLimit({ windowMs: 60_000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false,
      message: { error: 'Too many requests, please wait a minute.' } })
    : (_req, _res, next) => next());
  const writeLimiter = limiter(30);
  const askLimiter = limiter(15);

  app.get('/api/health', async (_req, res) => {
    const [chOk, pgOk] = await Promise.all([
      ch.ping().then((r) => r.success).catch(() => false),
      pg.query('SELECT 1').then(() => true).catch(() => false),
    ]);
    res.status(chOk && pgOk ? 200 : 503).json({ clickhouse: chOk, postgres: pgOk, ai: env.GEMINI_API_KEY ? 'gemini' : 'demo' });
  });

  // The 2017 history never changes, so these answers can be kept at Vercel's edge: repeat visits are
  // served from the CDN without waking a function or the database (stale copies refresh in the background).
  // Alerts, rules and live positions stay uncached because visitors change them or they move every second.
  const HISTORY = /^\/(overview|vehicles(\/\d+)?|trips(\/\d+\/\d+)?)$/;
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' && HISTORY.test(req.path)) {
      res.set('Cache-Control', 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800');
    }
    next();
  });

  app.use('/api', liveRoutes({ ch, pg, now }));
  app.use('/api', fleetRoutes({ ch, pg }));
  app.use('/api', tripRoutes({ ch, pg }));
  app.use('/api', alertRoutes({ ch, pg, writeLimiter }));
  app.use('/api', askRoutes({ ch, env, askLimiter }));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // One place that turns errors into clean JSON (no stack traces sent to the browser)
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: 'Invalid input', details: err.issues.map((i) => i.message) });
    }
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    console.error(err);
    res.status(500).json({ error: err.message?.startsWith('The AI model') || err.message?.startsWith('Gemini')
      ? err.message : 'Something went wrong on the server' });
  });

  return app;
}
