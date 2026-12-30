import { useEffect, useRef, useState } from 'react';

const EMPTY = { title: '', description: '', deadline: '', priority: 'medium', status: 'todo' };

export default function TaskForm({ task, onSave, onClose }) {
  const dialog = useRef(null);
  const [form, setForm] = useState(task ? { ...task, deadline: task.deadline || '' } : EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { dialog.current.showModal(); }, []);

  const bind = (name) => ({
    value: form[name],
    onChange: (e) => setForm({ ...form, [name]: e.target.value }),
  });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(form);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} onClose={onClose}>
      <form onSubmit={submit}>
        <h2>{task ? 'Edit task' : 'New task'}</h2>
        <label>Title<input required maxLength="120" {...bind('title')} /></label>
        <label>Description<textarea rows="4" maxLength="2000" {...bind('description')} /></label>
        <div className="row">
          <label>Deadline<input type="date" {...bind('deadline')} /></label>
          <label>Priority
            <select {...bind('priority')}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label>Status
            <select {...bind('status')}>
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="done">Done</option>
            </select>
          </label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save task'}</button>
        </div>
      </form>
    </dialog>
  );
}
