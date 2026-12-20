import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { post, setAccessToken, tryRefresh, get } from './api';
import { desktop } from './desktop';
import type { User } from './types';

type Theme = User['theme'];
interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

export function applyTheme(t: Theme) {
  try { localStorage.setItem('tf_theme', t); } catch { /* storage unavailable */ }
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  const accept = useCallback((data: { accessToken: string; user: User }) => {
    setAccessToken(data.accessToken);
    qc.clear();
    setUser(data.user);
    applyTheme(data.user.theme);
  }, [qc]);

  useEffect(() => {
    (async () => {
      if (desktop || await tryRefresh()) {
        try {
          const restored = (await get<{ user: User }>('/auth/me')).user;
          applyTheme(restored.theme);
          setUser(restored);
        } catch { /* stay signed out */ }
      }
      setLoading(false);
    })();
    const out = () => { setAccessToken(null); setUser(null); void qc.cancelQueries(); qc.clear(); };
    const storage = (e: StorageEvent) => { if (e.key === 'tf:logout') window.dispatchEvent(new Event('tf:signed-out')); };
    window.addEventListener('tf:signed-out', out);
    window.addEventListener('storage', storage);
    return () => { window.removeEventListener('tf:signed-out', out); window.removeEventListener('storage', storage); };
  }, [qc]);

  useEffect(() => {
    if (user?.theme !== 'system') return;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const changed = () => applyTheme('system');
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, [user?.theme]);

  const value = useMemo<AuthCtx>(() => ({
    user, loading,
    login: async (email, password) => accept(await post('/auth/login', { email, password })),
    register: async (name, email, password) =>
      accept(await post('/auth/register', { name, email, password, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })),
    logout: async () => {
      window.dispatchEvent(new Event('tf:signed-out'));
      try { localStorage.setItem('tf:logout', String(Date.now())); } catch { /* storage unavailable */ }
      await post('/auth/logout').catch(() => {});
    },
  }), [user, loading, accept, qc]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
