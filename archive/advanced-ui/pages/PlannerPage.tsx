import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, put } from '../lib/api';
import { fmtMinutes } from '../lib/format';
import { errorMessage } from '../lib/hooks';
import type { PlanItem, PlanResponse, Task } from '../lib/types';
import { EnergyPicker } from '../components/EnergyPicker';
import { Icon } from '../components/Icon';
import { TaskModal } from '../components/TaskModal';
import { TaskRow } from '../components/TaskItem';
import { useToast } from '../lib/toast';
import { QueryError } from '../components/QueryError';

export function PlannerPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['planner'], queryFn: () => get<PlanResponse>('/planner/today') });
  const [open, setOpen] = useState<Task | null>(null);
  const override = useMutation({
    mutationFn: (v: { id: string; mode: 'pin' | 'exclude' | 'clear' }) => put<PlanResponse>(`/planner/override/${v.id}`, { mode: v.mode }),
    onSuccess: (d) => { qc.setQueryData(['planner'], d); qc.invalidateQueries({ queryKey: ['dashboard'] }); qc.invalidateQueries({ queryKey: ['tasks'] }); },
    onError: (e) => toast({ kind: 'error', title: errorMessage(e) }),
  });

  if (isError) return <QueryError retry={refetch} message="Could not load your plan." />;
  if (isLoading || !data) return <p className="text-muted">Building your plan…</p>;
  const { plan } = data;
  const pct = plan.capacityMinutes > 0 ? Math.min(100, Math.round((plan.totalMinutes / plan.capacityMinutes) * 100)) : plan.totalMinutes > 0 ? 100 : 0;

  const actions = (item: PlanItem, inPlan: boolean) => (
    <div className="flex shrink-0 items-center self-center">
      {inPlan ? (
        <>
          <button className="btn-ghost !p-1.5" title={item.pinned ? 'Unpin' : 'Pin to today'} aria-label={item.pinned ? 'Unpin from today' : 'Pin to today'} onClick={() => override.mutate({ id: item.taskId, mode: item.pinned ? 'clear' : 'pin' })}><Icon name="pin" className={`h-4 w-4 ${item.pinned ? 'text-accent' : ''}`} /></button>
          <button className="btn-ghost !p-1.5" title="Not today" aria-label="Leave out of today" onClick={() => override.mutate({ id: item.taskId, mode: 'exclude' })}><Icon name="x" className="h-4 w-4" /></button>
        </>
      ) : <button className="btn-outline !py-1 text-xs" onClick={() => override.mutate({ id: item.taskId, mode: 'pin' })}>Add to today</button>}
    </div>
  );

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Daily plan</h1>
        <p className="mt-1 text-muted">Ranked by priority, deadlines, effort and your energy, and capped at the time you have.</p>
      </header>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="mb-2 text-sm font-bold">How much energy do you have right now?</h2>
          <EnergyPicker value={data.energy} />
        </div>
        <div>
          <div className="mb-1.5 flex justify-between text-sm"><span className="font-semibold">{fmtMinutes(plan.totalMinutes)} planned</span><span className="text-muted">of {fmtMinutes(plan.capacityMinutes)} remaining today</span></div>
          <p className="mb-2 text-xs text-muted">{fmtMinutes(plan.usedMinutes)} used from your {fmtMinutes(plan.dailyCapacityMinutes)} daily capacity.</p>
          <div className="h-3 overflow-hidden rounded-full bg-sunken"><div className={`h-full rounded-full ${plan.overbooked ? 'bg-danger' : 'forge-bar'}`} style={{ width: `${pct}%` }} /></div>
          {plan.overbooked && <p role="alert" className="mt-2 text-sm text-danger">You pinned more than fits in the day. Unpin something or raise your daily capacity in Settings.</p>}
        </div>
      </section>

      <section aria-label="Today's plan">
        <h2 className="mb-2 text-lg font-bold">Do today <span className="font-normal text-muted">{plan.scheduled.length}</span></h2>
        {plan.scheduled.length === 0 ? <div className="card p-8 text-center text-muted">Nothing to plan. Add tasks, or take the day off.</div> : (
          <div className="card divide-y divide-line/60 p-2">
            {plan.scheduled.map((i, idx) => (
              <div key={i.taskId}>
                <TaskRow task={i.task} onOpen={setOpen} extra={<><span className="self-center whitespace-nowrap text-xs text-muted">{idx + 1}. {fmtMinutes(i.minutes)}</span>{actions(i, true)}</>} />
                {i.reasons.length > 0 && <p className="-mt-1.5 pb-2 pl-11 text-xs text-muted">{i.reasons.join(', ')}</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      {plan.deferred.length > 0 && (
        <section aria-label="Doesn't fit today">
          <h2 className="mb-1 text-lg font-bold">Doesn't fit today <span className="font-normal text-muted">{plan.deferred.length}</span></h2>
          <p className="mb-2 text-sm text-muted">Adding these would go over your available time. Add one yourself to override.</p>
          <div className="card divide-y divide-line/60 p-2">{plan.deferred.map((i) => <TaskRow key={i.taskId} task={i.task} onOpen={setOpen} extra={<><span className="self-center text-xs text-muted">{fmtMinutes(i.minutes)}</span>{actions(i, false)}</>} />)}</div>
        </section>
      )}

      {plan.blocked.length > 0 && (
        <section aria-label="Blocked"><h2 className="mb-2 text-lg font-bold">Waiting on prerequisites <span className="font-normal text-muted">{plan.blocked.length}</span></h2>
          <div className="card divide-y divide-line/60 p-2">{plan.blocked.map((t) => <TaskRow key={t.id} task={t} onOpen={setOpen} />)}</div>
        </section>
      )}

      {plan.excluded.length > 0 && (
        <section aria-label="Left out today"><h2 className="mb-2 text-lg font-bold">Left out today</h2>
          <div className="card divide-y divide-line/60 p-2">{plan.excluded.map((t) => <TaskRow key={t.id} task={t} onOpen={setOpen} extra={<button className="btn-outline !py-1 self-center text-xs" onClick={() => override.mutate({ id: t.id, mode: 'clear' })}>Put back</button>} />)}</div>
        </section>
      )}

      {open && <TaskModal task={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
