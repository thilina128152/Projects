import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { get, patch, post } from '../lib/api';
import { errorMessage, useCompleteTask, useRefreshAll, useReopenTask } from '../lib/hooks';
import { fmtMinutes } from '../lib/format';
import { useToast } from '../lib/toast';
import type { Mission, MissionStep, MissionTemplate } from '../lib/types';
import { Icon } from '../components/Icon';
import { QueryError } from '../components/QueryError';

type Response = { templates: MissionTemplate[]; items: Mission[] };

export function MissionsPage() {
  const query = useQuery({ queryKey: ['missions'], queryFn: () => get<Response>('/missions') });
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const toast = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedStep, setSelectedStep] = useState<string | null>(null);
  const launch = useMutation({
    mutationFn: (templateKey: string) => post<{ item: Mission }>('/missions', { templateKey }),
    onSuccess: ({ item }) => {
      qc.setQueryData<Response>(['missions'], (old) => old ? { ...old, items: [item, ...old.items.filter((m) => m.id !== item.id)] } : old);
      setSelected(item.id);
      setSelectedStep(item.nextStepId ?? item.steps[0]?.id ?? null);
      void qc.invalidateQueries({ queryKey: ['projects'] });
      void refresh();
    },
    onError: (error) => toast({ kind: 'error', title: 'Could not start this mission', body: errorMessage(error) }),
  });
  if (query.isLoading) return <p className="text-muted">Loading your missions…</p>;
  if (query.isError || !query.data) return <QueryError retry={query.refetch} message="Could not load your missions." />;
  const { templates, items } = query.data;
  const mission = items.find((m) => m.id === selected) ?? items.find((m) => m.status === 'active') ?? items[0];
  const step = mission?.steps.find((s) => s.id === selectedStep) ?? mission?.steps.find((s) => s.id === mission.nextStepId) ?? mission?.steps[0];
  const finished = items.filter((m) => m.status === 'complete').length;

  return <div className="space-y-8">
    <header className="relative overflow-hidden rounded-2xl border border-accent/30 bg-panel p-6 sm:p-8">
      <div className="absolute -right-10 -top-12 h-52 w-52 rounded-full bg-accent/10" aria-hidden="true" />
      <div className="relative max-w-2xl">
        <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-accent"><Icon name="mission" className="h-4 w-4" />The deployment lab</p>
        <h1 className="text-3xl font-bold sm:text-4xl">Build it. Ship it. Prove it.</h1>
        <p className="mt-3 text-muted">Practice the work behind a reliable release. Follow a runbook, capture evidence, and rehearse recovery—one checkpoint at a time.</p>
        <div className="mt-5 flex flex-wrap gap-4 text-sm"><span><strong>{items.filter((m) => m.status === 'active').length}</strong> active missions</span><span className="text-muted"><strong className="text-ink">{finished}</strong> completed</span><span className="text-muted">Progress saved to your account</span></div>
      </div>
    </header>

    <section aria-label="Mission library">
      <h2 className="mb-3 text-lg font-bold">Choose your next challenge</h2>
      <div className="grid gap-4 lg:grid-cols-3">
        {templates.map((template, index) => {
          const existing = items.find((m) => m.templateKey === template.key);
          return <article key={template.key} className={clsx('card flex flex-col p-5', mission?.templateKey === template.key && 'border-accent/60')}>
            <div className="mb-5 flex items-center justify-between"><span className="font-display text-3xl font-bold text-muted/40">0{index + 1}</span><span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold text-muted">{template.difficulty}</span></div>
            <p className="mb-1 text-xs text-muted">{template.subtitle}</p>
            <h3 className="text-xl font-bold">{template.title}</h3>
            <p className="mt-2 flex-1 text-sm text-muted">{template.outcome}</p>
            <div className="mb-4 mt-4 flex flex-wrap gap-1.5">{template.tools.map((tool) => <span key={tool} className="rounded border border-line px-2 py-0.5 text-xs text-muted">{tool}</span>)}</div>
            <p className="mb-3 text-xs text-muted">{template.steps.length} checkpoints · {fmtMinutes(template.steps.reduce((sum, s) => sum + s.minutes, 0))} estimated</p>
            <button className={existing ? 'btn-outline' : 'btn-primary'} disabled={launch.isPending} onClick={() => {
              if (existing) { setSelected(existing.id); setSelectedStep(existing.nextStepId ?? existing.steps[0]?.id ?? null); }
              else launch.mutate(template.key);
            }}><Icon name={existing?.status === 'complete' ? 'check' : 'mission'} className="h-4 w-4" />{existing ? existing.status === 'complete' ? 'Review mission' : 'Continue mission' : launch.isPending && launch.variables === template.key ? 'Preparing…' : 'Start mission'}</button>
          </article>;
        })}
      </div>
    </section>

    {mission && step && <section className="space-y-4" aria-label="Mission workspace">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="mb-1 text-xs font-semibold uppercase tracking-wider text-accent">{mission.status === 'complete' ? 'Mission complete' : 'Mission in progress'}</p><h2 className="text-2xl font-bold">{mission.title}</h2></div>
        <span className="text-sm text-muted">{mission.completed} / {mission.total} checkpoints complete</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label="Mission completion" aria-valuenow={mission.progress} aria-valuemin={0} aria-valuemax={100}><div className="forge-bar h-full rounded-full" style={{ width: `${mission.progress}%` }} /></div>
      {mission.status === 'complete' && <div className="flex gap-3 rounded-xl border border-ok/30 bg-ok/10 p-4"><Icon name="trophy" className="h-6 w-6 shrink-0 text-ok" /><div><p className="font-bold">You have a release story to tell.</p><p className="mt-1 text-sm text-muted">Your verification notes and recovery results are saved below. Review them before your next deployment.</p></div></div>}
      <div className="grid items-start gap-5 lg:grid-cols-[17rem_1fr]">
        <nav className="card space-y-1 p-2" aria-label="Mission checkpoints">
          {mission.steps.map((s, index) => <button key={s.id} onClick={() => setSelectedStep(s.id)} aria-current={step.id === s.id ? 'step' : undefined} className={clsx('flex w-full items-start gap-3 rounded-lg p-3 text-left', step.id === s.id ? 'bg-accent/10' : 'hover:bg-sunken')}>
            <span className={clsx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', s.task.status === 'DONE' ? 'bg-ok/15 text-ok' : step.id === s.id ? 'bg-accent text-accent-ink' : 'bg-sunken text-muted')}>
              {s.task.status === 'DONE' ? <Icon name="check" className="h-3.5 w-3.5" /> : s.task.blocked ? <Icon name="lock" className="h-3 w-3" /> : index + 1}
            </span>
            <span><span className="block text-sm font-semibold">{s.task.title}</span><span className="mt-1 block text-xs text-muted">{s.task.status === 'DONE' ? 'Completed' : s.task.blocked ? 'Waiting on the previous checkpoint' : 'Ready to work on'} · {fmtMinutes(s.task.estimateMinutes)}</span></span>
          </button>)}
        </nav>
        <Checkpoint key={step.id} step={step} />
      </div>
    </section>}
    {!items.length && <p className="text-center text-sm text-muted">Start a mission to create its runbook, linked tasks, and verification checkpoints. You can also find those tasks in your daily planner.</p>}
  </div>;
}

function Checkpoint({ step }: { step: MissionStep }) {
  const [evidence, setEvidence] = useState(step.evidence);
  const refresh = useRefreshAll();
  const toast = useToast();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const done = step.task.status === 'DONE';
  const save = useMutation({
    mutationFn: () => patch(`/missions/${step.missionId}/steps/${step.id}`, { evidence }),
    onSuccess: () => { toast({ kind: 'success', title: 'Evidence saved' }); void refresh(); },
    onError: (error) => toast({ kind: 'error', title: 'Could not save evidence', body: errorMessage(error) }),
  });
  const check = useMutation({
    mutationFn: (value: { id: string; done: boolean }) => patch(`/tasks/checklist/${value.id}`, { done: value.done }),
    onSuccess: refresh,
    onError: (error) => toast({ kind: 'error', title: 'Could not update verification', body: errorMessage(error) }),
  });
  const checked = step.task.checklistItems.filter((c) => c.done).length;
  const ready = !step.task.blocked && checked === step.task.checklistItems.length && step.evidence.trim().length >= 20 && evidence.trim() === step.evidence;

  return <article className="card overflow-hidden">
    <header className="border-b border-line p-5 sm:p-6"><p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Checkpoint {step.position + 1}</p><h3 className="text-xl font-bold">{step.task.title}</h3><p className="mt-3 text-sm leading-relaxed text-muted">{step.objective}</p></header>
    <div className="space-y-6 p-5 sm:p-6">
      {step.task.blocked && !done && <p role="status" className="rounded-lg bg-brass/10 p-3 text-sm text-brass">You can read ahead. Finish the previous checkpoint before completing this one.</p>}
      <section><h4 className="mb-2 flex items-center gap-2 text-sm font-bold"><Icon name="terminal" className="h-4 w-4 text-accent" />How to verify</h4><p className="rounded-xl bg-sunken/60 p-4 text-sm leading-relaxed">{step.verification}</p></section>
      <fieldset><legend className="mb-3 text-sm font-bold">Verification checklist <span className="font-normal text-muted">{checked}/{step.task.checklistItems.length}</span></legend>
        <div className="space-y-3">{step.task.checklistItems.map((item) => <label key={item.id} className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--accent))]" checked={item.done} disabled={done || check.isPending} onChange={() => check.mutate({ id: item.id, done: !item.done })} /><span className={clsx(item.done && 'text-muted')}>{item.text}</span></label>)}</div>
      </fieldset>
      <section><label className="label" htmlFor={`evidence-${step.id}`}>Evidence from your lab</label><textarea id={`evidence-${step.id}`} className="field min-h-[140px] font-mono text-xs leading-relaxed" maxLength={5000} value={evidence} onChange={(event) => setEvidence(event.target.value)} placeholder="Paste a health response, a workflow URL, or notes about what you observed…" />
        <p className="mt-2 text-xs text-muted">Self-reported evidence, saved to your account. Add at least 20 characters. Keep passwords and access keys out of these notes.</p>
        <button className="btn-outline mt-3" disabled={save.isPending || evidence.trim().length < 20 || evidence.trim() === step.evidence} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Save evidence'}</button>
      </section>
      <section className="rounded-xl border border-brass/20 bg-brass/5 p-4"><h4 className="mb-2 text-sm font-bold">If it goes wrong</h4><p className="text-sm leading-relaxed text-muted">{step.rollback}</p></section>
      <footer className="border-t border-line pt-4">
        {done ? <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-sm font-semibold text-ok"><Icon name="check" className="h-4 w-4" />Checkpoint complete</span><button className="btn-ghost" disabled={reopen.isPending} onClick={() => reopen.mutate(step.task.id)}>Reopen checkpoint</button></div>
          : <><button className="btn-primary" disabled={!ready || complete.isPending || save.isPending || check.isPending} onClick={() => complete.mutate({ id: step.task.id })}><Icon name="check" className="h-4 w-4" />{complete.isPending ? 'Completing…' : 'Complete checkpoint'}</button>{!ready && <p className="mt-2 text-xs text-muted">Finish the prerequisite, check every verification item, and save your evidence to continue.</p>}</>}
      </footer>
    </div>
  </article>;
}
