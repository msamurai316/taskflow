export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const PRIORITIES = ['low', 'medium', 'high'];
const STATUSES = ['todo', 'in_progress', 'done'];

const fail = (message) => { throw new HttpError(400, message); };

function text(value, field, { min = 0, max }) {
  if (typeof value !== 'string') fail(`${field} must be text`);
  if (value.includes('\0')) fail(`${field} contains invalid characters`);
  const trimmed = value.trim();
  if (trimmed.length < min) fail(`${field} is required`);
  if (trimmed.length > max) fail(`${field} must be ${max} characters or fewer`);
  return trimmed;
}

function deadline(value) {
  if (value === null || value === '') return null;
  if (typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)) return value;
  }
  return fail('Deadline must be a valid date (YYYY-MM-DD)');
}

function oneOf(value, field, allowed) {
  if (!allowed.includes(value)) fail(`${field} must be one of: ${allowed.join(', ')}`);
  return value;
}

const TASK_FIELDS = {
  title: (v) => text(v, 'Title', { min: 1, max: 120 }),
  description: (v) => text(v, 'Description', { max: 2000 }),
  deadline,
  priority: (v) => oneOf(v, 'Priority', PRIORITIES),
  status: (v) => oneOf(v, 'Status', STATUSES),
};

function object(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('A JSON object body is required');
  return body;
}

// partial = true for PATCH: only supplied fields are validated and returned.
export function parseTask(body, { partial = false } = {}) {
  const input = object(body);
  const out = {};
  for (const [field, check] of Object.entries(TASK_FIELDS)) {
    if (input[field] !== undefined) out[field] = check(input[field]);
  }
  if (partial) {
    if (!Object.keys(out).length) fail('No valid fields to update');
    return out;
  }
  if (out.title === undefined) fail('Title is required');
  return { description: '', deadline: null, priority: 'medium', status: 'todo', ...out };
}

export function parseCredentials(body, { register = false } = {}) {
  const input = object(body);
  const email = text(input.email, 'Email', { min: 1, max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a valid email address');

  const { password } = input;
  if (typeof password !== 'string' || !password) fail('Password is required');
  // bcrypt only reads the first 72 bytes, so longer passwords are rejected.
  if (Buffer.byteLength(password) > 72) fail('Password must be 72 bytes or fewer');
  if (!register) return { email, password };

  if (password.length < 8) fail('Password must be at least 8 characters');
  return { email, password, name: text(input.name, 'Name', { min: 1, max: 60 }) };
}
