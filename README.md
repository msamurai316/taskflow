# Taskflow

Personal task manager: React + Express, PostgreSQL in production, SQLite locally.

Needs Node.js 22.13 or newer (up to 24).

## Run locally (SQLite)

    npm install
    npm run dev        # builds the UI, starts http://localhost:3000
    npm test

`npm run dev` has no hot reload. Rerun it after code changes.
Optional settings: copy `.env.example` to `.env`.

To run the tests against PostgreSQL, set `TEST_DATABASE_URL` to a **throwaway** database
(macOS/Linux: `TEST_DATABASE_URL=postgresql://... npm test`).

## Environment variables

| Name | Purpose |
| --- | --- |
| `PORT` | Listening port (Render sets it) |
| `DATABASE_URL` | PostgreSQL connection string. Required in production |
| `NODE_ENV` | `production` turns on Secure cookies |
| `SQLITE_PATH` | Local database file (default `data/taskflow.db`) |

## Deploy on Render

1. Push this folder to a GitHub repository.
2. Create a Render PostgreSQL database.
3. Create a Web Service from the repository, in the same region.
   - Build command: `npm install && npm run build`
   - Start command: `npm start`
   - Health check path: `/api/health`
4. Add `NODE_ENV=production`, `NODE_VERSION=22` and `DATABASE_URL` (the database's internal URL).

Tables are created automatically on startup.

## API

| Method | Path |
| --- | --- |
| POST | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` |
| GET | `/api/auth/me`, `/api/health` |
| GET, POST | `/api/tasks` |
| GET, PUT, PATCH, DELETE | `/api/tasks/:id` |
| PATCH | `/api/tasks/:id/status`, `/api/tasks/:id/priority` |

## Limitations

- No password reset or email verification.
- Tables are created if missing, but schema changes need manual migrations.
- The login rate limit is held in memory, per server instance.
