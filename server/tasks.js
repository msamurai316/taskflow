import crypto from 'node:crypto';
import express from 'express';
import { HttpError, parseTask } from './validate.js';

const COLUMNS = 'id, title, description, deadline, priority, status, created_at, updated_at';

// Every query filters on user_id. Another user's task returns 404, not 403,
// so the API never confirms that an id exists.
export function taskRoutes(db) {
  const router = express.Router();
  const notFound = () => new HttpError(404, 'Task not found');

  async function findTask(id, userId) {
    const [task] = await db.query(`SELECT ${COLUMNS} FROM tasks WHERE id = $1 AND user_id = $2`, [id, userId]);
    if (!task) throw notFound();
    return task;
  }

  // Column names come from the validator's fixed list, never from the client.
  async function update(req, res, changes) {
    const fields = { ...changes, updated_at: new Date().toISOString() };
    const names = Object.keys(fields);
    const set = names.map((name, i) => `${name} = $${i + 1}`).join(', ');
    const [task] = await db.query(
      `UPDATE tasks SET ${set} WHERE id = $${names.length + 1} AND user_id = $${names.length + 2}
       RETURNING ${COLUMNS}`,
      [...Object.values(fields), req.params.id, req.user.id],
    );
    if (!task) throw notFound();
    res.json({ task });
  }

  router.param('id', (_req, _res, next, id) => (/^[0-9a-f-]{36}$/.test(id) ? next() : next(notFound())));

  router.get('/', async (req, res) => {
    const tasks = await db.query(
      `SELECT ${COLUMNS} FROM tasks WHERE user_id = $1 ORDER BY created_at DESC`, [req.user.id],
    );
    res.json({ tasks });
  });

  router.get('/:id', async (req, res) => {
    res.json({ task: await findTask(req.params.id, req.user.id) });
  });

  router.post('/', async (req, res) => {
    const t = parseTask(req.body);
    const now = new Date().toISOString();
    const [task] = await db.query(
      `INSERT INTO tasks (id, user_id, title, description, deadline, priority, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNS}`,
      [crypto.randomUUID(), req.user.id, t.title, t.description, t.deadline, t.priority, t.status, now, now],
    );
    res.status(201).json({ task });
  });

  // PUT replaces the whole task; PATCH changes only what is sent.
  router.put('/:id', (req, res) => update(req, res, parseTask(req.body)));
  router.patch('/:id', (req, res) => update(req, res, parseTask(req.body, { partial: true })));

  router.patch('/:id/status', (req, res) =>
    update(req, res, parseTask({ status: req.body?.status }, { partial: true })));
  router.patch('/:id/priority', (req, res) =>
    update(req, res, parseTask({ priority: req.body?.priority }, { partial: true })));

  router.delete('/:id', async (req, res) => {
    const deleted = await db.query(
      'DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id', [req.params.id, req.user.id],
    );
    if (!deleted.length) throw notFound();
    res.status(204).end();
  });

  return router;
}
