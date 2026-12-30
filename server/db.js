import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     email TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     created_at TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS tasks (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     title TEXT NOT NULL,
     description TEXT NOT NULL DEFAULT '',
     deadline TEXT,
     priority TEXT NOT NULL CHECK (priority IN ('low','medium','high')),
     status TEXT NOT NULL CHECK (status IN ('todo','in_progress','done')),
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   )`,
  'CREATE INDEX IF NOT EXISTS tasks_user_idx ON tasks(user_id)',
  'CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)',
];

// Queries are written with $1, $2... (PostgreSQL style). Each placeholder must
// appear once, in order, so SQLite can swap them for "?".
export async function createDb({ databaseUrl, sqlitePath } = {}) {
  let query, close;

  if (databaseUrl) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: databaseUrl });
    pool.on('error', (err) => console.error('PostgreSQL pool error:', err.message));
    query = async (sql, params = []) => (await pool.query(sql, params)).rows;
    close = () => pool.end();
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    const file = sqlitePath || 'data/taskflow.db';
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    const sqlite = new DatabaseSync(file);
    sqlite.exec('PRAGMA foreign_keys = ON');
    query = async (sql, params = []) =>
      sqlite.prepare(sql.replace(/\$\d+/g, '?')).all(...params).map((row) => ({ ...row }));
    close = async () => sqlite.close();
  }

  for (const statement of SCHEMA) await query(statement);
  return { query, close, kind: databaseUrl ? 'postgres' : 'sqlite' };
}
