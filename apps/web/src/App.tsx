import { useState } from 'react';
import { useAuth } from './lib/auth';
import { AuthPage } from './pages/AuthPage';
import { SimpleTasksPage } from './pages/SimpleTasksPage';
import { AppBackground } from './components/AppBackground';
import { ProjectsPage } from './pages/ProjectsPage';
import { desktop } from './lib/desktop';
import { OnlineWorkspace } from './components/OnlineWorkspace';

export default function App() {
  const { user, loading, logout } = useAuth();
  const [page, setPage] = useState<'tasks' | 'projects'>('tasks');

  return (
    <AppBackground>
      <header className="brand-header">
        <span className="brand-name">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          Projects
        </span>
        {desktop ? <OnlineWorkspace openOnline={desktop.openOnline} /> :
          user && <button className="text-button" onClick={() => { setPage('tasks'); void logout(); }}>Sign out</button>}
      </header>
      {loading ? <div className="app-loading">Loading…</div> : user ? (
        page === 'projects'
          ? <ProjectsPage onBack={() => setPage('tasks')} />
          : <SimpleTasksPage onOpenProjects={() => setPage('projects')} />
      ) : desktop ? <div className="app-loading" role="alert">Could not open the local workspace. Restart Projects to try again.</div> : <AuthPage />}
    </AppBackground>
  );
}
