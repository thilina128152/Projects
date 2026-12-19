import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { get } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtClock, useFocus } from '../lib/focus';
import { fmtMinutes } from '../lib/format';
import { useCompleteTask, useTasks } from '../lib/hooks';
import type { FocusToday } from '../lib/types';
import { QueryError } from '../components/QueryError';

export function FocusPage() {
  const { user } = useAuth();
  const f = useFocus();
  const complete = useCompleteTask();
  const { data: tasks = [] } = useTasks({ includeSubtasks: 'true', sort: 'priority', dir: 'desc' });
  const todayQuery = useQuery({ queryKey: ['focus', 'today'], queryFn: () => get<FocusToday>('/focus/today') });
  const { data: today } = todayQuery;
  const [finishing, setFinishing] = useState(false);
  const [taskId, setTaskId] = useState('');
  const [minutes, setMinutes] = useState<number | ''>('');

  const open = tasks.filter((t) => t.status !== 'DONE' && !t.blocked);
  const current = tasks.find((t) => t.id === f.taskId);
  const running = f.phase !== 'idle';
  const progress = f.total ? 1 - f.remaining / f.total : 0;
  const R = 110, C = 2 * Math.PI * R;

  return (
    <div className={clsx('space-y-8', f.zen && running && 'mx-auto max-w-xl pt-10')}>
      {!(f.zen && running) && <header><h1 className="text-3xl font-bold">Focus</h1><p className="mt-1 text-muted">One task, one timer. Time is logged against the task automatically.</p></header>}

      <section className="card flex flex-col items-center gap-6 p-8" aria-label="Timer">
        <div className="relative h-64 w-64">
          <svg viewBox="0 0 256 256" className="h-full w-full -rotate-90" role="img" aria-label={`${fmtClock(running ? f.remaining : (minutes || user?.focusMinutes || 25) * 60)} remaining`}>
            <circle cx="128" cy="128" r={R} fill="none" strokeWidth="10" className="stroke-sunken" />
            <circle cx="128" cy="128" r={R} fill="none" strokeWidth="10" strokeLinecap="round" className={f.phase === 'break' ? 'stroke-brass' : 'stroke-accent'}
              strokeDasharray={C} strokeDashoffset={C * (1 - progress)} style={{ transition: 'stroke-dashoffset .5s linear' }} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-6xl font-bold tabular-nums">{fmtClock(running ? f.remaining : (Number(minutes) || user?.focusMinutes || 25) * 60)}</span>
            <span className="mt-1 text-sm text-muted">{f.phase === 'focus' ? 'Focusing' : f.phase === 'break' ? 'Break' : 'Ready'}</span>
          </div>
        </div>

        {running ? (
          <div className="text-center">
            {f.phase === 'focus' && <p className="mb-4 max-w-sm text-sm">{f.taskTitle ?? 'Open focus session'}</p>}
            <div className="flex flex-wrap justify-center gap-2">
              {f.phase === 'focus' && current && <button className="btn-outline" disabled={finishing || complete.isPending || current.status === 'DONE'} onClick={async () => {
                setFinishing(true);
                try { if (await f.stop()) await complete.mutateAsync({ id: current.id }); } catch { /* mutation displays the error */ } finally { setFinishing(false); }
              }}>Mark “{current.title.slice(0, 24)}” done</button>}
              <button className="btn-outline" onClick={() => f.setZen(!f.zen)}>{f.zen ? 'Show navigation' : 'Hide distractions'}</button>
              {f.phase === 'break' ? <button className="btn-primary" onClick={f.skipBreak}>Skip break</button> : <button className="btn-danger" onClick={f.stop}>End session</button>}
            </div>
          </div>
        ) : (
          <div className="grid w-full max-w-md gap-3 sm:grid-cols-[1fr_7rem]">
            <div>
              <label className="label" htmlFor="f-task">Work on</label>
              <select id="f-task" className="field" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
                <option value="">No specific task</option>{open.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="f-min">Minutes</label>
              <input id="f-min" className="field" type="number" min={1} max={180} placeholder={String(user?.focusMinutes ?? 25)} value={minutes} onChange={(e) => setMinutes(e.target.value ? Math.min(180, Math.max(1, Number(e.target.value))) : '')} />
            </div>
            <button className="btn-primary sm:col-span-2" onClick={() => { const t = open.find((x) => x.id === taskId); f.start(t ? { id: t.id, title: t.title } : null, minutes ? Number(minutes) : undefined); f.setZen(true); }}>Start focus</button>
            <p className="text-xs text-muted sm:col-span-2">Breaks are {user?.breakMinutes} min, with a {user?.longBreakMinutes} min break after every fourth session. Change these in Settings.</p>
          </div>
        )}
        {f.cycles > 0 && <p className="text-sm text-muted">{f.cycles} session{f.cycles > 1 ? 's' : ''} finished in this sitting</p>}
      </section>

      {todayQuery.isError && <QueryError retry={todayQuery.refetch} message="Could not load your focus history." />}
      {!(f.zen && running) && (
        <section className="grid gap-6 md:grid-cols-2">
          <div className="card p-5">
            <h2 className="text-lg font-bold">Today</h2>
            <p className="mt-1 font-display text-3xl font-bold">{fmtMinutes(Math.round((today?.focusedSeconds ?? 0) / 60))}</p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {today?.sessions.length === 0 && <li className="text-muted">No sessions yet today.</li>}
              {today?.sessions.map((s) => (
                <li key={s.id} className="flex justify-between gap-3"><span className="truncate">{s.task?.title ?? 'Open session'}</span><span className="shrink-0 text-muted">{fmtMinutes(Math.round(s.focusedSeconds / 60))}{s.completedCycle ? '' : ' (ended early)'}</span></li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <h2 className="text-lg font-bold">Completed today</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {today?.completedToday.length === 0 && <li className="text-muted">Nothing completed yet.</li>}
              {today?.completedToday.map((t) => <li key={t.id}>{t.title}</li>)}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
