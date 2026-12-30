import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { HttpError, parseCredentials } from './validate.js';

const COOKIE = 'taskflow_session';
const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
// Compared against when the email is unknown, so timing does not reveal accounts.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomUUID(), 12);

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const publicUser = ({ id, name, email }) => ({ id, name, email });

export function authRoutes(db, { secureCookies }) {
  const router = express.Router();
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 50,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in 15 minutes.' },
  });

  async function endSession(req) {
    const token = req.cookies[COOKIE];
    if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  }

  async function startSession(req, res, userId) {
    await endSession(req);
    await db.query('DELETE FROM sessions WHERE expires_at < $1', [new Date().toISOString()]);
    const token = crypto.randomBytes(32).toString('base64url');
    await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
      hashToken(token), userId, new Date(Date.now() + LIFETIME_MS).toISOString(),
    ]);
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: LIFETIME_MS });
  }

  async function requireAuth(req, _res, next) {
    const token = req.cookies[COOKIE];
    if (token) {
      const [user] = await db.query(
        `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > $2`,
        [hashToken(token), new Date().toISOString()],
      );
      if (user) {
        req.user = user;
        return next();
      }
    }
    throw new HttpError(401, 'Please log in to continue');
  }

  router.post('/register', limiter, async (req, res) => {
    const { name, email, password } = parseCredentials(req.body, { register: true });
    const user = { id: crypto.randomUUID(), name, email };
    const inserted = await db.query(
      `INSERT INTO users (id, name, email, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING RETURNING id`,
      [user.id, name, email, await bcrypt.hash(password, 12), new Date().toISOString()],
    );
    if (!inserted.length) throw new HttpError(409, 'An account with that email already exists');
    await startSession(req, res, user.id);
    res.status(201).json({ user });
  });

  router.post('/login', limiter, async (req, res) => {
    const { email, password } = parseCredentials(req.body);
    const [user] = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    const matches = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !matches) throw new HttpError(401, 'Incorrect email or password');
    await startSession(req, res, user.id);
    res.json({ user: publicUser(user) });
  });

  router.post('/logout', async (req, res) => {
    await endSession(req);
    res.clearCookie(COOKIE, cookieOptions);
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

  return { router, requireAuth };
}
