import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import clsx from 'clsx';
import { get } from '../lib/api';
import { WEEKDAYS, fmtMinutes } from '../lib/format';
import type { Analytics } from '../lib/types';
import { QueryError } from '../components/QueryError';

const RANGES = [{ id: 'day', label: 'Today' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }] as const;
const axis = { fontSize: 12, fill: 'rgb(var(--muted))' };
const tip = { contentStyle: { background: 'rgb(var(--panel))', border: '1px solid rgb(var(--line))', borderRadius: 10, fontSize: 13 } };
const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function AnalyticsPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('week');
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['analytics', range], queryFn: () => get<Analytics>(`/analytics?range=${range}`) });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Analytics</h1>
        <div className="flex rounded-lg border border-line p-0.5" role="tablist" aria-label="Range">
          {RANGES.map((r) => <button key={r.id} role="tab" aria-selected={range === r.id} onClick={() => setRange(r.id)} className={clsx('rounded-md px-3 py-1.5 text-sm font-medium', range === r.id ? 'bg-sunken' : 'text-muted')}>{r.label}</button>)}
        </div>
      </header>

      {isError ? <QueryError retry={refetch} message="Could not load your analytics." /> : isLoading || !data ? <p className="text-muted">Crunching your numbers…</p> : (
        <>
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Metric label="Tasks completed" value={String(data.totals.completed)} />
            <Metric label="Completion rate" value={data.totals.completionRate == null ? '–' : `${Math.round(data.totals.completionRate * 100)}%`} hint="Of tasks due in this period" />
            <Metric label="Time worked" value={fmtMinutes(data.totals.focusMinutes)} hint="From focus sessions" />
            <Metric label="Average score" value={`${data.totals.averageScore}`} hint="Out of 100" />
          </section>

          {range !== 'day' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title="Productivity trend">
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={data.series}><CartesianGrid stroke="rgb(var(--line))" vertical={false} /><XAxis dataKey="day" tickFormatter={short} tick={axis} minTickGap={24} /><YAxis domain={[0, 100]} tick={axis} width={32} /><Tooltip {...tip} labelFormatter={short} /><Line type="monotone" dataKey="score" name="Score" stroke="rgb(var(--accent))" strokeWidth={2.5} dot={false} /></LineChart>
                </ResponsiveContainer>
              </Panel>
              <Panel title="Completed vs created">
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={data.series}><CartesianGrid stroke="rgb(var(--line))" vertical={false} /><XAxis dataKey="day" tickFormatter={short} tick={axis} minTickGap={24} /><YAxis allowDecimals={false} tick={axis} width={32} /><Tooltip {...tip} labelFormatter={short} /><Bar dataKey="created" name="Created" fill="rgb(var(--muted))" radius={[3, 3, 0, 0]} /><Bar dataKey="completed" name="Completed" fill="rgb(var(--accent))" radius={[3, 3, 0, 0]} /></BarChart>
                </ResponsiveContainer>
              </Panel>
              <Panel title="Focus minutes per day">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={data.series}><CartesianGrid stroke="rgb(var(--line))" vertical={false} /><XAxis dataKey="day" tickFormatter={short} tick={axis} minTickGap={24} /><YAxis tick={axis} width={32} /><Tooltip {...tip} labelFormatter={short} /><Bar dataKey="focusMinutes" name="Minutes" fill="rgb(var(--brass))" radius={[3, 3, 0, 0]} /></BarChart>
                </ResponsiveContainer>
              </Panel>
              <Panel title="Most productive days" note="Tasks completed per weekday, last 100 days">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={data.productiveDays.map((d) => ({ ...d, name: WEEKDAYS[d.weekday] }))}><CartesianGrid stroke="rgb(var(--line))" vertical={false} /><XAxis dataKey="name" tick={axis} /><YAxis allowDecimals={false} tick={axis} width={32} /><Tooltip {...tip} /><Bar dataKey="count" name="Completed" fill="rgb(var(--accent))" radius={[3, 3, 0, 0]} /></BarChart>
                </ResponsiveContainer>
              </Panel>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Overdue">
              <div className="grid grid-cols-3 gap-3 text-center">
                <Mini label="Overdue now" value={data.overdue.now} danger={data.overdue.now > 0} /><Mini label="Done on time" value={data.overdue.completedOnTime} /><Mini label="Done late" value={data.overdue.completedLate} />
              </div>
              {data.overdue.oldest.length > 0 && <ul className="mt-4 space-y-1 text-sm">{data.overdue.oldest.map((t) => <li key={t.id} className="flex justify-between gap-3"><span className="truncate">{t.title}</span><span className="shrink-0 text-muted">{short(t.dueDate.slice(0, 10))}</span></li>)}</ul>}
            </Panel>

            <Panel title="Estimate accuracy">
              {data.estimation.accuracyPercent == null ? <p className="text-sm text-muted">Add an estimate to a task and complete it. Your accuracy shows up here after the first one.</p> : (
                <>
                  <p className="font-display text-4xl font-bold">{data.estimation.accuracyPercent}%</p>
                  <p className="mt-1 text-sm text-muted">
                    {data.estimation.bias === 'underestimate' && `Tasks usually take about ${data.estimation.avgRatio}× your estimate. Try padding estimates.`}
                    {data.estimation.bias === 'overestimate' && `Tasks usually take about ${data.estimation.avgRatio}× your estimate. You can estimate tighter.`}
                    {data.estimation.bias === 'accurate' && 'Your estimates are right on average.'}
                    {' '}Based on {data.estimation.count} task{data.estimation.count === 1 ? '' : 's'}.
                  </p>
                </>
              )}
            </Panel>
          </div>

          <Panel title="Procrastination">
            {data.procrastination.flagged.length === 0 && data.procrastination.insights.length === 0 ? <p className="text-sm text-muted">No tasks have been postponed repeatedly. Nice.</p> : (
              <div className="space-y-4">
                {data.procrastination.insights.map((i) => <p key={i} className="text-sm">{i}</p>)}
                <ul className="space-y-3">
                  {data.procrastination.flagged.map((f) => (
                    <li key={f.taskId} className="rounded-lg bg-sunken/60 p-3">
                      <div className="flex justify-between gap-3"><span className="font-semibold">{f.title}</span><span className={clsx('shrink-0 text-sm', f.severity === 'high' ? 'text-danger' : 'text-brass')}>Postponed {f.postponeCount}×</span></div>
                      <p className="mt-1 text-sm text-muted">{f.suggestion}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

const Metric = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div className="card p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 font-display text-3xl font-bold">{value}</p>{hint && <p className="text-xs text-muted">{hint}</p>}</div>
);
const Mini = ({ label, value, danger }: { label: string; value: number; danger?: boolean }) => (
  <div><p className={clsx('font-display text-3xl font-bold', danger && 'text-danger')}>{value}</p><p className="text-xs text-muted">{label}</p></div>
);
const Panel = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <section className="card p-5"><h2 className="text-lg font-bold">{title}</h2>{note && <p className="mb-2 text-xs text-muted">{note}</p>}<div className="mt-3">{children}</div></section>
);
