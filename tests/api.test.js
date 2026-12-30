import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.js';
import { createDb } from '../server/db.js';

// Uses in-memory SQLite, or PostgreSQL when TEST_DATABASE_URL is set.
let db, server, base;
const run = Date.now();

before(async () => {
  db = await createDb({ databaseUrl: process.env.TEST_DATABASE_URL, sqlitePath: ':memory:' });
  await new Promise((resolve) => { server = createApp(db).listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  server.closeAllConnections();
  server.close();
  await db.query('DELETE FROM users WHERE email LIKE $1', [`%-${run}@test.dev`]);
  await db.close();
});

async function call(method, path, { body, cookie, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const text = await res.text();
  return {
    status: res.status,
    data: text ? JSON.parse(text) : null,
    setCookie: res.headers.get('set-cookie'),
  };
}

const password = 'correct-horse-9';
const account = (name) => ({ name, email: `${name}-${run}@test.dev`, password });

async function register(name) {
  const res = await call('POST', '/auth/register', { body: account(name) });
  assert.equal(res.status, 201);
  return res.setCookie.split(';')[0];
}

test('registration hashes passwords and sets an HTTP-only cookie', async () => {
  const res = await call('POST', '/auth/register', { body: account('asha') });
  assert.equal(res.status, 201);
  assert.match(res.setCookie, /HttpOnly/);
  assert.match(res.setCookie, /SameSite=Lax/);
  assert.equal(res.data.user.password_hash, undefined);
  const [row] = await db.query('SELECT password_hash FROM users WHERE email = $1', [account('asha').email]);
  assert.match(row.password_hash, /^\$2[aby]\$12\$/);
  assert.equal((await call('POST', '/auth/register', { body: account('asha') })).status, 409);
});

test('login, session check and logout', async () => {
  await register('ravi');
  const { email } = account('ravi');
  assert.equal((await call('POST', '/auth/login', { body: { email, password: 'wrong-pass' } })).status, 401);
  const login = await call('POST', '/auth/login', { body: { email: email.toUpperCase(), password } });
  assert.equal(login.status, 200);
  const cookie = login.setCookie.split(';')[0];
  assert.equal((await call('GET', '/auth/me', { cookie })).status, 200);
  assert.equal((await call('POST', '/auth/logout', { cookie })).status, 204);
  assert.equal((await call('GET', '/auth/me', { cookie })).status, 401);
});

test('expired and forged sessions are rejected', async () => {
  const cookie = await register('old');
  await db.query(
    'UPDATE sessions SET expires_at = $1 WHERE user_id = (SELECT id FROM users WHERE email = $2)',
    ['2000-01-01T00:00:00.000Z', account('old').email],
  );
  assert.equal((await call('GET', '/tasks', { cookie })).status, 401);
  assert.equal((await call('GET', '/tasks', { cookie: 'taskflow_session=forged' })).status, 401);
  assert.equal((await call('GET', '/tasks')).status, 401);
});

test('task create, read, update and delete', async () => {
  const cookie = await register('meera');
  const created = await call('POST', '/tasks', {
    cookie, body: { title: '  Lab report ', description: 'DSP', deadline: '2027-01-15', priority: 'high' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.data.task.title, 'Lab report');
  assert.equal(created.data.task.status, 'todo');
  const url = `/tasks/${created.data.task.id}`;

  assert.equal((await call('GET', '/tasks', { cookie })).data.tasks.length, 1);
  assert.equal((await call('GET', url, { cookie })).data.task.deadline, '2027-01-15');

  const put = await call('PUT', url, { cookie, body: { title: 'Final report', priority: 'low' } });
  assert.equal(put.status, 200);
  assert.equal(put.data.task.deadline, null);
  const patched = await call('PATCH', url, { cookie, body: { description: 'v2' } });
  assert.equal(patched.data.task.title, 'Final report');
  assert.equal((await call('PATCH', `${url}/status`, { cookie, body: { status: 'done' } })).data.task.status, 'done');
  assert.equal((await call('PATCH', `${url}/priority`, { cookie, body: { priority: 'medium' } })).data.task.priority, 'medium');

  assert.equal((await call('DELETE', url, { cookie })).status, 204);
  assert.equal((await call('GET', url, { cookie })).status, 404);
});

test('users cannot see or change each other\'s tasks', async () => {
  const owner = await register('owner');
  const intruder = await register('intruder');
  const { data } = await call('POST', '/tasks', { cookie: owner, body: { title: 'Private' } });
  const url = `/tasks/${data.task.id}`;
  const attempts = [
    ['GET', url], ['DELETE', url],
    ['PUT', url, { title: 'hacked' }], ['PATCH', url, { title: 'hacked' }],
    ['PATCH', `${url}/status`, { status: 'done' }], ['PATCH', `${url}/priority`, { priority: 'high' }],
  ];
  for (const [method, path, body] of attempts) {
    assert.equal((await call(method, path, { cookie: intruder, body })).status, 404, `${method} ${path}`);
  }
  assert.equal((await call('GET', '/tasks', { cookie: intruder })).data.tasks.length, 0);
  const still = (await call('GET', url, { cookie: owner })).data.task;
  assert.deepEqual([still.title, still.status, still.priority], ['Private', 'todo', 'medium']);
});

test('invalid input is rejected', async () => {
  const cookie = await register('val');
  const bad = [
    {}, { title: '   ' }, { title: 'x'.repeat(121) }, { title: 'a', priority: 'urgent' },
    { title: 'a', status: 'x' }, { title: 'a', deadline: '2027-02-30' }, { title: 5 },
    { title: 'a', deadline: 'tomorrow' }, { title: 'a\u0000b' },
  ];
  for (const body of bad) {
    assert.equal((await call('POST', '/tasks', { cookie, body })).status, 400, JSON.stringify(body));
  }
  assert.equal((await call('POST', '/tasks', { cookie, raw: '{bad' })).status, 400);
  assert.equal((await call('PATCH', '/tasks/not-an-id', { cookie, body: { title: 'a' } })).status, 404);
  assert.equal((await call('POST', '/auth/register', { body: { ...account('short'), password: '123' } })).status, 400);
  assert.equal((await call('GET', '/nope')).status, 404);
});

test('task text is stored literally', async () => {
  const cookie = await register('sql');
  const title = "'); DROP TABLE tasks; -- $1 ?";
  assert.equal((await call('POST', '/tasks', { cookie, body: { title } })).data.task.title, title);
  assert.equal((await call('GET', '/tasks', { cookie })).data.tasks[0].title, title);
});
