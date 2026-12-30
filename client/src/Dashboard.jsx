import { useEffect, useState } from 'react';
import { api } from './api.js';
import TaskForm from './TaskForm.jsx';

const FILTERS = { all: 'All', todo: 'To do', in_progress: 'In progress', done: 'Done' };

// Today in the viewer's own time zone, as YYYY-MM-DD.
const today = () => new Date().toLocaleDateString('en-CA');
const formatDate = (value) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export default function Dashboard({ user, onSignedOut }) {
  const [tasks, setTasks] = useState([]);
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null); // null = closed, {} = new, task = edit
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // An expired session on any request sends the user back to the login screen.
  async function request(path, options) {
    try {
      return await api(path, options);
    } catch (err) {
      if (err.status === 401) onSignedOut();
      throw err;
    }
  }

  async function run(action) {
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    run(async () => setTasks((await request('/tasks')).tasks)).finally(() => setLoading(false));
  }, []);

  const replace = (task) => setTasks((list) => list.map((t) => (t.id === task.id ? task : t)));

  async function save({ title, description, deadline, priority, status }) {
    const body = { title, description, deadline, priority, status };
    if (editing.id) {
      replace((await request(`/tasks/${editing.id}`, { method: 'PUT', body })).task);
    } else {
      const { task } = await request('/tasks', { method: 'POST', body });
      setTasks((list) => [task, ...list]);
    }
  }

  const change = (task, field, value) => run(async () => {
    const data = await request(`/tasks/${task.id}/${field}`, { method: 'PATCH', body: { [field]: value } });
    replace(data.task);
  });

  const remove = (task) => {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    run(async () => {
      await request(`/tasks/${task.id}`, { method: 'DELETE' });
      setTasks((list) => list.filter((t) => t.id !== task.id));
    });
  };

  const logout = () => run(async () => {
    await api('/auth/logout', { method: 'POST' });
    onSignedOut();
  });

  const count = (key) => (key === 'all' ? tasks.length : tasks.filter((t) => t.status === key).length);
  const percent = tasks.length ? Math.round((count('done') / tasks.length) * 100) : 0;
  const visible = filter === 'all' ? tasks : tasks.filter((t) => t.status === filter);

  return (
    <>
      <header>
        <strong>Taskflow</strong>
        <span className="user">{user.name}</span>
        <button onClick={logout}>Log out</button>
      </header>
      <main className="dashboard">
        <div className="title-row">
          <h1>My tasks</h1>
          <button className="primary" onClick={() => setEditing({})}>+ New task</button>
        </div>

        <section className="card">
          <div className="title-row">
            <span>{count('done')} of {tasks.length} completed</span>
            <strong>{percent}%</strong>
          </div>
          <progress max="100" value={percent} aria-label="Completion progress" />
        </section>

        <nav aria-label="Filter by status">
          {Object.entries(FILTERS).map(([key, label]) => (
            <button key={key} className={filter === key ? 'active' : ''} aria-pressed={filter === key}
              onClick={() => setFilter(key)}>
              {label} <span>{count(key)}</span>
            </button>
          ))}
        </nav>

        {error && <p className="error" role="alert">{error}</p>}
        {loading && <p className="muted">Loading tasks…</p>}
        {!loading && !visible.length && <p className="card muted">No tasks here yet.</p>}

        <ul>
          {visible.map((task) => (
            <li key={task.id} className={`card ${task.status}`}>
              <div className="title-row">
                <h3>{task.title}</h3>
                <span className={`badge ${task.priority}`}>{task.priority}</span>
              </div>
              {task.description && <p className="description">{task.description}</p>}
              {task.deadline && (
                <p className={task.status !== 'done' && task.deadline < today() ? 'error' : 'muted'}>
                  Due {formatDate(task.deadline)}
                  {task.status !== 'done' && task.deadline < today() && ' · Overdue'}
                </p>
              )}
              <div className="actions">
                <select aria-label="Status" value={task.status}
                  onChange={(e) => change(task, 'status', e.target.value)}>
                  <option value="todo">To do</option>
                  <option value="in_progress">In progress</option>
                  <option value="done">Done</option>
                </select>
                <select aria-label="Priority" value={task.priority}
                  onChange={(e) => change(task, 'priority', e.target.value)}>
                  <option value="low">Low priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="high">High priority</option>
                </select>
                <button onClick={() => setEditing(task)}>Edit</button>
                <button className="danger" onClick={() => remove(task)}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      </main>
      {editing && <TaskForm task={editing.id ? editing : null} onSave={save} onClose={() => setEditing(null)} />}
    </>
  );
}
