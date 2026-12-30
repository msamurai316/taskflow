import { useState } from 'react';
import { api } from './api.js';

export default function AuthForm({ onSignedIn }) {
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const register = mode === 'register';

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = Object.fromEntries(new FormData(event.target));
      const data = await api(`/auth/${mode}`, { method: 'POST', body });
      onSignedIn(data.user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <form className="card" onSubmit={submit}>
        <h1>Taskflow</h1>
        <p className="muted">{register ? 'Create your account' : 'Log in to your tasks'}</p>
        {register && (
          <label>Name<input name="name" required maxLength="60" autoComplete="name" /></label>
        )}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>
          Password
          <input name="password" type="password" required minLength={register ? 8 : undefined}
            autoComplete={register ? 'new-password' : 'current-password'} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? 'Please wait…' : register ? 'Create account' : 'Log in'}
        </button>
        <button type="button" className="link"
          onClick={() => { setMode(register ? 'login' : 'register'); setError(''); }}>
          {register ? 'Have an account? Log in' : 'New here? Create an account'}
        </button>
      </form>
    </main>
  );
}
