import { useAuth } from './lib/auth';
import { AuthPage } from './pages/AuthPage';
import { SimpleTasksPage } from './pages/SimpleTasksPage';
import { AppBackground } from './components/AppBackground';

export default function App() {
  const { user, loading } = useAuth();

  return (
    <AppBackground>
      {loading ? <div className="app-loading">Loading…</div> : user ? <SimpleTasksPage /> : <AuthPage />}
    </AppBackground>
  );
}
