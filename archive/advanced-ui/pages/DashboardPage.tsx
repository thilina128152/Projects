import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { get } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtMinutes } from '../lib/format';
import type { Dashboard, Task } from '../lib/types';
import { EnergyPicker } from '../components/EnergyPicker';
import { Icon } from '../components/Icon';
import { TaskModal } from '../components/TaskModal';
import { PriorityBadge, TaskRow } from '../components/TaskItem';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

export function DashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => get<Dashboard>('/dashboard') });
  const [open, setOpen] = useState<Task | null>(null);
  const [creating, setCreating] = useState(false);

  if (isLoading) return <p className="text-muted">Loading your day…</p>;
  if (error || !data) return <p className="text-danger">Couldn't load the dashboard. Refresh to try again.</p>;

  const pct = data.progress.total ? Math.round((data.progress.done / data.progress.total) * 100) : 0;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{greeting()}, {user?.name.split(' ')[0]}.</h1>
          <p className="mt-1 text-muted">
            {data.progress.total === 0 ? 'Nothing is scheduled yet. Add a task to get started.'
              : data.progress.remaining === 0 ? 'Everything planned for today is done.'
              : `${data.progress.remaining} task${data.progress.remaining === 1 ? '' : 's'} left for today.`}
          </p>
        </div>
        <button className="btn-primary" onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />New task</button>
      </header>

      <section aria-label="Today's progress" className="card p-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold">Today's progress</h2>
          <span className="text-sm text-muted">{data.progress.done} of {data.progress.total} done</span>
        </div>
        <div className="mt-4 h-4 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="forge-bar h-full rounded-full" style={{ width: `${pct}%` }} />
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Stat label="Productivity score" value={`${data.score}`} suffix="/ 100" />
          <Stat label="Focus time" value={fmtMinutes(data.focusMinutes)} />
          <Stat label="Current streak" value={`${data.streak}`} suffix={data.streak === 1 ? 'day' : 'days'} accent={data.activeToday} />
          <Stat label={`Level ${data.level.level}`} value={`${data.level.xp}`} suffix="XP" />
        </dl>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-5" aria-label="Smart planner recommendations">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold">Work on next</h2>
            <Link to="/planner" className="text-sm font-semibold text-accent">Open daily plan</Link>
          </div>
          <div className="mb-4"><EnergyPicker value={data.energy} /></div>
          {data.recommendations.length === 0 ? <p className="py-4 text-sm text-muted">No open tasks to recommend. Add one and the planner will rank it.</p> : (
            <div className="-mx-1 space-y-0.5">
              {data.recommendations.map((r) => (
                <div key={r.taskId}>
                  <TaskRow task={r.task} onOpen={setOpen} extra={<span className="self-center text-xs text-muted">{fmtMinutes(r.minutes)}</span>} />
                  {r.reasons.length > 0 && <p className="-mt-1 mb-1 pl-11 text-xs text-muted">{r.reasons.slice(0, 3).join(', ')}</p>}
                </div>
              ))}
            </div>
          )}
          {data.plan.overbooked && <p className="mt-3 text-sm text-brass">Your pinned tasks add up to more than your {fmtMinutes(data.plan.capacityMinutes)} for today.</p>}
        </section>

        <div className="space-y-6">
          <TaskList title="Overdue" count={data.overdueCount} tasks={data.overdue} empty="Nothing overdue." onOpen={setOpen} tone="danger" />
          <TaskList title="Upcoming deadlines" tasks={data.upcoming} empty="No deadlines in the next 7 days." onOpen={setOpen} />
        </div>
      </div>

      {open && <TaskModal task={open} onClose={() => setOpen(null)} />}
      {creating && <TaskModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function Stat({ label, value, suffix, accent }: { label: string; value: string; suffix?: string; accent?: boolean }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 flex items-baseline gap-1.5">
        <span className="font-display text-3xl font-bold">{value}</span>
        {suffix && <span className="text-sm text-muted">{suffix}</span>}
        {accent && <Icon name="flame" className="h-4 w-4 self-center text-brass" />}
      </dd>
    </div>
  );
}

function TaskList({ title, count, tasks, empty, onOpen, tone }: { title: string; count?: number; tasks: Task[]; empty: string; onOpen: (t: Task) => void; tone?: 'danger' }) {
  return (
    <section className="card p-5" aria-label={title}>
      <h2 className={`mb-2 text-lg font-bold ${tone === 'danger' && tasks.length ? 'text-danger' : ''}`}>{title}{count ? ` (${count})` : ''}</h2>
      {tasks.length === 0 ? <p className="text-sm text-muted">{empty}</p> : <div className="-mx-1 space-y-0.5">{tasks.map((t) => <TaskRow key={t.id} task={t} onOpen={onOpen} />)}</div>}
    </section>
  );
}

export { PriorityBadge };
