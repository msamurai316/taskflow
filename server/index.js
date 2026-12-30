import { createApp } from './app.js';
import { createDb } from './db.js';

const production = process.env.NODE_ENV === 'production';
const port = process.env.PORT || 3000;

// Refuse to fall back to SQLite in production: Render's disk is wiped on redeploy.
if (production && !process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required when NODE_ENV=production');
  process.exit(1);
}

const db = await createDb({
  databaseUrl: process.env.DATABASE_URL,
  sqlitePath: process.env.SQLITE_PATH,
});

const server = createApp(db, { production }).listen(port, (err) => {
  if (err) throw err;
  console.log(`Taskflow running on http://localhost:${port} (${db.kind})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    server.closeAllConnections();
  });
}
