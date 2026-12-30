import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import AuthForm from './AuthForm.jsx';
import Dashboard from './Dashboard.jsx';
import './styles.css';

function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking
  const [error, setError] = useState('');

  useEffect(() => {
    api('/auth/me')
      .then((data) => setUser(data.user))
      .catch((err) => (err.status === 401 ? setUser(null) : setError(err.message)));
  }, []);

  if (error) return <p className="center error">{error} Reload to try again.</p>;
  if (user === undefined) return <p className="center">Loading…</p>;
  return user
    ? <Dashboard user={user} onSignedOut={() => setUser(null)} />
    : <AuthForm onSignedIn={setUser} />;
}

createRoot(document.getElementById('root')).render(<App />);
