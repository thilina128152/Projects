import { useAuth } from './lib/auth';
import { AuthPage } from './pages/AuthPage';
import { SimpleTasksPage } from './pages/SimpleTasksPage';
import { AppBackground } from './components/AppBackground';

export default function App() {
  const { user, loading, logout } = useAuth();

  return (
    <AppBackground>
      <header className="brand-header">
        <span className="brand-name"><span className="brand-mark" aria-hidden="true">✓</span>Daymark</span>
        {user && <button className="text-button" onClick={logout}>Sign out</button>}
      </header>
      {loading ? <div className="app-loading">Loading…</div> : user ? <SimpleTasksPage /> : <AuthPage />}
    </AppBackground>
  );
}
