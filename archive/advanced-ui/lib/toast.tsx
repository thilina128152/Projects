import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import clsx from 'clsx';

type Kind = 'info' | 'success' | 'error';
interface Toast { id: number; kind: Kind; title: string; body?: string }
const Ctx = createContext<(t: Omit<Toast, 'id' | 'kind'> & { kind?: Kind }) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id' | 'kind'> & { kind?: Kind }) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all.slice(-3), { id, kind: t.kind ?? 'info', title: t.title, body: t.body }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), 5000);
  }, []);

  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={clsx('pointer-events-auto rounded-xl border bg-panel p-3 shadow-lg', t.kind === 'error' ? 'border-danger/50' : t.kind === 'success' ? 'border-accent/50' : 'border-line')}>
            <p className="text-sm font-semibold">{t.title}</p>
            {t.body && <p className="mt-0.5 text-sm text-muted">{t.body}</p>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
