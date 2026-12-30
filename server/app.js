import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { authRoutes } from './auth.js';
import { taskRoutes } from './tasks.js';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

export function createApp(db, { production = false } = {}) {
  const app = express();
  if (production) app.set('trust proxy', 1); // Render terminates TLS in front of the app.

  app.use(helmet({
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: production ? [] : null } },
    strictTransportSecurity: production,
  }));
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ ok: true, database: db.kind });
  });

  const auth = authRoutes(db, { secureCookies: production });
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auth', auth.router);
  app.use('/api/tasks', auth.requireAuth, taskRoutes(db));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Route not found' }));

  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    let message = err.message;
    if (err.type === 'entity.parse.failed') message = 'Request body is not valid JSON';
    if (status >= 500) message = 'Something went wrong';
    res.status(status).json({ error: message });
  });

  return app;
}
