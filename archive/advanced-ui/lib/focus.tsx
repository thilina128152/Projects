import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { post } from './api';
import { useAuth } from './auth';
import { useToast } from './toast';
import { useRefreshAll } from './hooks';

type Phase = 'idle' | 'focus' | 'break';
interface Timer {
  id: string;
  phase: 'focus' | 'break';
  startedAt: number;
  endsAt: number;
  total: number;
  plannedMinutes: number;
  task: { id: string; title: string } | null;
}
interface SavedSession {
  id: string;
  taskId: string | null;
  startedAt: string;
  endedAt: string;
  plannedMinutes: number;
  focusedSeconds: number;
  completedCycle: boolean;
}
interface FocusCtx {
  phase: Phase;
  remaining: number;
  total: number;
  cycles: number;
  taskId: string | null;
  taskTitle: string | null;
  zen: boolean;
  setZen: (z: boolean) => void;
  start: (task?: { id: string; title: string } | null, minutes?: number) => void;
  stop: () => Promise<boolean>;
  skipBreak: () => void;
}
const Ctx = createContext<FocusCtx>(null!);
export const useFocus = () => useContext(Ctx);

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch { /* keep running in memory */ }
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <FocusSessionProvider key={user?.id ?? 'signed-out'}>{children}</FocusSessionProvider>;
}

function FocusSessionProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const refresh = useRefreshAll();
  const key = `tf:focus:${user?.id ?? 'signed-out'}`;
  const queueKey = `${key}:pending`;
  const [timer, setTimer] = useState<Timer | null>(() => {
    const saved = user ? read<Timer | null>(key, null) : null;
    return saved && Number.isFinite(saved.endsAt) && Number.isFinite(saved.startedAt) && saved.total > 0 && saved.total <= 180 * 60 && ['focus', 'break'].includes(saved.phase) ? saved : null;
  });
  const active = useRef(timer);
  const pending = useRef<SavedSession[]>(read(queueKey, []));
  const flushing = useRef<Promise<boolean> | null>(null);
  const mounted = useRef(true);
  const [now, setNow] = useState(Date.now());
  const [cycles, setCycles] = useState(0);
  const [zen, setZen] = useState(false);

  const changeTimer = useCallback((next: Timer | null) => {
    active.current = next;
    write(key, next);
    setTimer(next);
    setNow(Date.now());
  }, [key]);

  const flush = useCallback((): Promise<boolean> => {
    if (!user) return Promise.resolve(false);
    if (flushing.current) return flushing.current;
    const run = async () => {
      pending.current = read(queueKey, pending.current);
      for (const session of [...pending.current]) {
        if (!mounted.current) return false;
        try {
          const result = await post<{ newAchievements?: { name: string; description: string }[] } | undefined>('/focus/sessions', session);
          pending.current = read<SavedSession[]>(queueKey, pending.current).filter((s) => s.id !== session.id);
          write(queueKey, pending.current);
          if (mounted.current) result?.newAchievements?.forEach((a) => toast({ kind: 'success', title: `Achievement: ${a.name}`, body: a.description }));
        } catch {
          if (mounted.current) toast({ kind: 'error', title: 'Focus time saved on this device', body: 'It will sync when the connection is restored.' });
          return false;
        }
      }
      if (mounted.current) void refresh();
      return true;
    };
    const work = (async () => typeof navigator !== 'undefined' && navigator.locks
      ? await navigator.locks.request(queueKey, run) : await run())();
    const result = work.finally(() => { flushing.current = null; });
    flushing.current = result;
    return result;
  }, [user?.id, queueKey, toast]);

  const enqueue = useCallback((current: Timer, completed: boolean) => {
    const endedAt = Math.min(Date.now(), current.endsAt);
    const seconds = Math.min(current.total, Math.floor((endedAt - current.startedAt) / 1000));
    if (seconds < 10) return;
    pending.current = read(queueKey, pending.current);
    if (!pending.current.some((s) => s.id === current.id)) {
      pending.current.push({ id: current.id, taskId: current.task?.id ?? null,
        startedAt: new Date(current.startedAt).toISOString(), endedAt: new Date(endedAt).toISOString(),
        plannedMinutes: current.plannedMinutes, focusedSeconds: seconds, completedCycle: completed });
      write(queueKey, pending.current);
    }
  }, [queueKey]);

  useEffect(() => {
    mounted.current = true;
    const retry = () => { if (user && read<SavedSession[]>(queueKey, pending.current).length) void flush(); };
    const out = () => { mounted.current = false; changeTimer(null); };
    const storage = (event: StorageEvent) => {
      if (event.key === key) { const next = read<Timer | null>(key, null); active.current = next; setTimer(next); setNow(Date.now()); }
    };
    retry();
    const interval = setInterval(retry, 30_000);
    window.addEventListener('online', retry);
    window.addEventListener('storage', storage);
    window.addEventListener('tf:signed-out', out);
    return () => {
      mounted.current = false;
      clearInterval(interval);
      window.removeEventListener('online', retry);
      window.removeEventListener('storage', storage);
      window.removeEventListener('tf:signed-out', out);
    };
  }, [user?.id, key, queueKey, flush, changeTimer]);

  useEffect(() => {
    if (!timer) return;
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [timer?.id]);

  const remaining = timer ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000)) : 0;
  useEffect(() => {
    const current = active.current;
    if (!user || !current || remaining > 0) return;
    if (current.phase === 'focus') {
      enqueue(current, true);
      const nextCycles = cycles + 1;
      setCycles(nextCycles);
      const minutes = nextCycles % 4 === 0 ? user.longBreakMinutes : user.breakMinutes;
      const began = Date.now();
      changeTimer({ ...current, id: crypto.randomUUID(), phase: 'break', startedAt: began, endsAt: began + minutes * 60_000, total: minutes * 60 });
      toast({ kind: 'success', title: 'Focus session complete', body: 'Take a break. Your session is ready to sync.' });
      void flush();
      try { if ('Notification' in window && Notification.permission === 'granted') new Notification('TaskForge', { body: 'Focus session complete. Time for a break.' }); } catch { /* notifications unavailable */ }
    } else {
      changeTimer(null);
      setZen(false);
      toast({ title: 'Break over', body: 'Ready when you are.' });
    }
  }, [remaining, timer?.id, user?.id, enqueue, changeTimer, flush, toast, cycles]);

  const start = useCallback((task?: { id: string; title: string } | null, minutes?: number) => {
    if (!user || active.current) return;
    const plannedMinutes = Math.min(180, Math.max(1, Math.round(minutes ?? user.focusMinutes)));
    const startedAt = Date.now();
    changeTimer({ id: crypto.randomUUID(), phase: 'focus', startedAt, endsAt: startedAt + plannedMinutes * 60_000, total: plannedMinutes * 60, plannedMinutes, task: task ?? null });
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => {});
  }, [user, changeTimer]);

  const stop = useCallback(async () => {
    const current = active.current;
    if (current?.phase === 'focus') enqueue(current, false);
    changeTimer(null);
    setZen(false);
    return flush();
  }, [enqueue, changeTimer, flush]);
  const skipBreak = useCallback(() => { changeTimer(null); setZen(false); }, [changeTimer]);
  const value = useMemo<FocusCtx>(() => ({ phase: timer?.phase ?? 'idle', remaining, total: timer?.total ?? 0,
    cycles, taskId: timer?.task?.id ?? null, taskTitle: timer?.task?.title ?? null,
    zen, setZen, start, stop, skipBreak }), [timer, remaining, cycles, zen, start, stop, skipBreak]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const fmtClock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
