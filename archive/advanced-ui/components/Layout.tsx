import { useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { get } from '../lib/api';
import { useAuth, applyTheme } from '../lib/auth';
import { fmtClock, useFocus } from '../lib/focus';
import { useToast } from '../lib/toast';
import { Icon } from './Icon';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'home' },
  { to: '/missions', label: 'DevOps Missions', icon: 'mission' },
  { to: '/tasks', label: 'Tasks', icon: 'tasks' },
  { to: '/planner', label: 'Daily plan', icon: 'plan' },
  { to: '/focus', label: 'Focus', icon: 'focus' },
  { to: '/analytics', label: 'Analytics', icon: 'chart' },
  { to: '/achievements', label: 'Progress', icon: 'trophy' },
  { to: '/settings', label: 'Settings', icon: 'gear' },
];

function useReminders() {
  const toast = useToast();
  useEffect(() => {
    const check = async () => {
      try {
        const { items } = await get<{ items: { id: string; title: string }[] }>('/tasks/reminders/due');
        for (const t of items) {
          toast({ title: 'Reminder', body: t.title });
          if ('Notification' in window && Notification.permission === 'granted') new Notification('TaskForge reminder', { body: t.title });
        }
      } catch { /* offline or signed out */ }
    };
    check();
    const id = setInterval(check, 30_000);
    return () => clearInterval(id);
  }, [toast]);
}

export function Layout() {
  const { user, logout, updateUser } = useAuth();
  const focus = useFocus();
  const { pathname } = useLocation();
  useReminders();

  const dark = document.documentElement.classList.contains('dark');
  const hideChrome = focus.zen && focus.phase !== 'idle' && pathname === '/focus';

  return (
    <div className="flex min-h-full">
      {!hideChrome && (
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-panel px-3 py-5 md:flex">
          <div className="mb-6 px-3 font-display text-xl font-bold tracking-tight">TaskForge</div>
          <nav className="flex flex-1 flex-col gap-0.5" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => clsx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium', isActive ? 'bg-accent/12 text-accent' : 'text-muted hover:bg-sunken hover:text-ink')}>
                <Icon name={n.icon} className="h-[18px] w-[18px]" />{n.label}
              </NavLink>
            ))}
          </nav>
          <div className="border-t border-line pt-3">
            <div className="mb-2 truncate px-3 text-sm font-semibold">{user?.name}</div>
            <div className="flex gap-1">
              <button className="btn-ghost flex-1 !justify-start" onClick={() => updateUser({ theme: dark ? 'light' : 'dark' }).catch(() => applyTheme(dark ? 'light' : 'dark'))}>
                <Icon name={dark ? 'sun' : 'moon'} className="h-4 w-4" />{dark ? 'Light' : 'Dark'}
              </button>
              <button className="btn-ghost" onClick={logout} aria-label="Sign out" title="Sign out"><Icon name="out" className="h-4 w-4" /></button>
            </div>
          </div>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {!hideChrome && (
          <nav className="sticky top-0 z-30 flex gap-1 overflow-x-auto border-b border-line bg-panel px-2 py-2 md:hidden" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => clsx('flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium', isActive ? 'bg-accent/12 text-accent' : 'text-muted')}>
                <Icon name={n.icon} className="h-4 w-4" />{n.label}
              </NavLink>
            ))}
          </nav>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8"><Outlet /></main>
      </div>

      {focus.phase !== 'idle' && pathname !== '/focus' && (
        <NavLink to="/focus" className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-bg shadow-lg">
          <Icon name="focus" className="h-4 w-4" />{focus.phase === 'focus' ? 'Focus' : 'Break'} {fmtClock(focus.remaining)}
        </NavLink>
      )}
    </div>
  );
}
