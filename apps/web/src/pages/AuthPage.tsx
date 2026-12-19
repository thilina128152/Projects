import { useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/api';

export function AuthPage() {
  const { login, register } = useAuth();
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (creatingAccount) await register(name, email, password);
      else await login(email, password);
    } catch (error) {
      setError(error instanceof ApiError
        ? error.details?.[0]?.message ?? error.message
        : 'Could not reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function switchForm() {
    setCreatingAccount(!creatingAccount);
    setError('');
  }

  return (
    <main className="auth-page">
      <header className="auth-header">
        <h1>My tasks</h1>
        <p>{creatingAccount ? 'Create an account to save your list.' : 'Sign in to your list.'}</p>
      </header>

      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="input-group">
          {creatingAccount && (
            <label>Name
              <input value={name} onChange={(event) => setName(event.target.value)}
                required maxLength={80} autoComplete="name" />
            </label>
          )}
          <label>Email
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)}
              required autoComplete="email" placeholder="you@example.com" />
          </label>
          <label>Password
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)}
              required minLength={creatingAccount ? 8 : 1} maxLength={128}
              autoComplete={creatingAccount ? 'new-password' : 'current-password'} />
          </label>
        </div>
        {creatingAccount && <p className="form-hint">Use at least 8 characters for your password.</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="primary-button" disabled={busy}>
          {busy ? 'Please wait…' : creatingAccount ? 'Create account' : 'Sign in'}
        </button>
        <button className="text-button switch-form" type="button" onClick={switchForm} disabled={busy}>
          {creatingAccount ? 'Already have an account? Sign in' : 'Create an account'}
        </button>
      </form>
    </main>
  );
}
