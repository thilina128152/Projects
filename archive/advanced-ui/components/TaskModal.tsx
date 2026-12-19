import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { del, get, patch, post } from '../lib/api';
import { ENERGY_LABEL, PRIORITIES, PRIORITY_LABEL, fmtLocalDefault, fromLocalInput, toLocalInput } from '../lib/format';
import { errorMessage, useCompleteTask, useDeleteTask, useNamed, useRefreshAll, useReopenTask, useTasks } from '../lib/hooks';
import { useToast } from '../lib/toast';
import type { Energy, Priority, Recurrence, Task, TaskRef } from '../lib/types';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { Link } from 'react-router-dom';

interface Props { task?: Task | null; defaults?: Partial<Pick<Task, 'dueDate' | 'projectId' | 'status'>>; onClose: () => void }

export function TaskModal({ task: initial, defaults, onClose }: Props) {
  const id = initial?.id;
  const live = useQuery({ queryKey: ['tasks', 'one', id], enabled: !!id, queryFn: () => get<{ item: Task }>(`/tasks/${id}`).then((r) => r.item), initialData: initial ?? undefined });
  const task = id ? live.data ?? initial! : null;

  const projects = useNamed('projects');
  const categories = useNamed('categories');
  const tags = useNamed('tags');
  const toast = useToast();
  const refresh = useRefreshAll();

  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'MEDIUM');
  const [energy, setEnergy] = useState<Energy>(task?.energy ?? 'MEDIUM');
  const [due, setDue] = useState(toLocalInput(task?.dueDate ?? defaults?.dueDate ?? null));
  const [reminder, setReminder] = useState(toLocalInput(task?.reminderAt ?? null));
  const [recurrence, setRecurrence] = useState<Recurrence>(task?.recurrence ?? 'NONE');
  const [every, setEvery] = useState(task?.recurrenceEvery ?? 1);
  const [estimate, setEstimate] = useState(task?.estimateMinutes?.toString() ?? '');
  const [actual, setActual] = useState(task?.actualMinutes?.toString() ?? '');
  const [projectId, setProjectId] = useState(task?.projectId ?? defaults?.projectId ?? '');
  const [categoryId, setCategoryId] = useState(task?.categoryId ?? '');
  const [tagIds, setTagIds] = useState<string[]>(task?.tags.map((t) => t.id) ?? []);
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: () => {
      const body = {
        title, description, priority, energy,
        dueDate: fromLocalInput(due), reminderAt: fromLocalInput(reminder),
        recurrence, recurrenceEvery: every,
        estimateMinutes: estimate ? Number(estimate) : null,
        actualMinutes: actual ? Number(actual) : null,
        projectId: projectId || null, categoryId: categoryId || null, tagIds,
      };
      return id ? patch(`/tasks/${id}`, body) : post('/tasks', { ...body, ...(defaults?.status && { status: defaults.status }) });
    },
    onSuccess: () => { refresh(); toast({ kind: 'success', title: id ? 'Task saved' : 'Task created' }); onClose(); },
    onError: (e) => setError(errorMessage(e)),
  });

  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); if (recurrence !== 'NONE' && !due) return setError('Recurring tasks need a due date.'); save.mutate(); };
  const toggleTag = (tid: string) => setTagIds((c) => (c.includes(tid) ? c.filter((x) => x !== tid) : [...c, tid]));

  return (
    <Modal title={id ? 'Edit task' : 'New task'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {task?.missionStep && <p className="rounded-lg bg-accent/10 p-3 text-sm">This task is a mission checkpoint. <Link className="font-semibold text-accent underline" to="/missions" onClick={onClose}>Open DevOps Missions</Link> to save evidence and complete its verification.</p>}
        <div>
          <label className="label" htmlFor="t-title">Title</label>
          <input id="t-title" className="field" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="What needs doing?" required />
        </div>
        <div>
          <label className="label" htmlFor="t-desc">Notes</label>
          <textarea id="t-desc" className="field min-h-[72px]" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="t-pri">Priority</label>
            <select id="t-pri" className="field" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="t-energy">Energy needed</label>
            <select id="t-energy" className="field" value={energy} onChange={(e) => setEnergy(e.target.value as Energy)}>
              {(Object.keys(ENERGY_LABEL) as Energy[]).map((e) => <option key={e} value={e}>{ENERGY_LABEL[e]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="t-est">Estimate (minutes)</label>
            <input id="t-est" className="field" type="number" min={1} max={1440} value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="30" />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="t-actual">Actual time worked (minutes)</label>
          <input id="t-actual" className="field" type="number" min={0} max={10000} value={actual} onChange={(e) => setActual(e.target.value)} placeholder="Calculated from saved focus sessions if left blank" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="t-due">Due</label>
            <input id="t-due" className="field" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
            {!due && <button type="button" className="mt-1 text-xs text-accent" onClick={() => setDue(fmtLocalDefault())}>Set to end of today</button>}
          </div>
          <div>
            <label className="label" htmlFor="t-rem">Reminder</label>
            <input id="t-rem" className="field" type="datetime-local" value={reminder} onChange={(e) => setReminder(e.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="t-rec">Repeats</label>
            <div className="flex gap-2">
              <select id="t-rec" className="field" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
                <option value="NONE">Does not repeat</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option>
              </select>
              {recurrence !== 'NONE' && (
                <input aria-label="Repeat every" className="field !w-20" type="number" min={1} max={30} value={every} onChange={(e) => setEvery(Math.max(1, Number(e.target.value) || 1))} />
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="t-proj">Project</label>
              <select id="t-proj" className="field" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">None</option>{projects.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-cat">Category</label>
              <select id="t-cat" className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">None</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
        </div>

        <div>
          <span className="label">Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {tags.data?.length === 0 && <span className="text-sm text-muted">Create tags in Settings to use them here.</span>}
            {tags.data?.map((t) => (
              <button key={t.id} type="button" aria-pressed={tagIds.includes(t.id)} onClick={() => toggleTag(t.id)}
                className={clsx('rounded-full border px-2.5 py-1 text-xs font-medium', tagIds.includes(t.id) ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted hover:bg-sunken')}>
                #{t.name}
              </button>
            ))}
          </div>
        </div>

        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex items-center justify-between gap-2">
          <div>{task && <DeleteButton id={task.id} onDone={onClose} />}</div>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn-primary" disabled={save.isPending}>{id ? 'Save changes' : 'Create task'}</button>
          </div>
        </div>
      </form>

      {task && <Extras task={task} />}
    </Modal>
  );
}

function DeleteButton({ id, onDone }: { id: string; onDone: () => void }) {
  const del = useDeleteTask();
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" className="btn-danger" onClick={() => setSure(true)}><Icon name="trash" className="h-4 w-4" />Delete</button>;
  return (
    <span className="flex items-center gap-1">
      <button type="button" className="btn-danger" onClick={() => del.mutate(id, { onSuccess: onDone })}>Delete for good</button>
      <button type="button" className="btn-ghost" onClick={() => setSure(false)}>Keep</button>
    </span>
  );
}

/** Everything that only makes sense on a saved task: status actions, checklist, subtasks, dependencies. */
function Extras({ task }: { task: Task }) {
  const refresh = useRefreshAll();
  const toast = useToast();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const all = useTasks({ includeSubtasks: 'true' });
  const [item, setItem] = useState('');
  const [sub, setSub] = useState('');
  const [dep, setDep] = useState('');

  const run = (fn: () => Promise<unknown>) => async () => { try { await fn(); refresh(); } catch (e) { toast({ kind: 'error', title: errorMessage(e) }); } };
  const tomorrow = () => { const d = task.dueDate ? new Date(task.dueDate) : new Date(); d.setDate(d.getDate() + 1); return d.toISOString(); };

  const candidates = (all.data ?? []).filter((t) => t.id !== task.id && t.status !== 'DONE' && !task.prerequisites.some((p) => p.id === t.id));

  return (
    <div className="mt-6 space-y-6 border-t border-line pt-5">
      <div className="flex flex-wrap gap-2">
        {task.status !== 'DONE' ? (
          <>
            <button className="btn-primary" disabled={task.blocked || complete.isPending} onClick={() => complete.mutate({ id: task.id })}>
              <Icon name="check" className="h-4 w-4" />{task.blocked ? 'Blocked by prerequisites' : 'Mark done'}
            </button>
            {task.status === 'TODO' && <button className="btn-outline" onClick={run(() => patch(`/tasks/${task.id}`, { status: 'IN_PROGRESS' }))}>Start working</button>}
            <button className="btn-outline" onClick={run(() => post(`/tasks/${task.id}/postpone`, { dueDate: tomorrow() }))}>Postpone a day</button>
          </>
        ) : <button className="btn-outline" onClick={() => reopen.mutate(task.id)}>Reopen</button>}
        {task.status === 'DONE' && task.estimateMinutes && task.actualMinutes != null && (
          <span className="self-center text-sm text-muted">Estimated {task.estimateMinutes} min, took {task.actualMinutes} min</span>
        )}
      </div>

      <section>
        <h3 className="mb-2 text-sm font-bold">Dependencies</h3>
        <DependencyFlow task={task} />
        <div className="mt-2 flex gap-2">
          <select aria-label="Add prerequisite" className="field" value={dep} onChange={(e) => setDep(e.target.value)}>
            <option value="">Needs another task finished first…</option>
            {candidates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          <button className="btn-outline shrink-0" disabled={!dep} onClick={run(async () => { await post(`/tasks/${task.id}/dependencies`, { dependsOnId: dep }); setDep(''); })}>Add</button>
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-bold">Checklist</h3>
        <ul className="space-y-1">
          {task.checklistItems.map((c) => (
            <li key={c.id} className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={c.done} onChange={run(() => patch(`/tasks/checklist/${c.id}`, { text: c.text, done: !c.done }))} aria-label={c.text} />
              <span className={clsx('flex-1 text-sm', c.done && 'text-muted line-through')}>{c.text}</span>
              <button className="btn-ghost !p-1" aria-label={`Remove ${c.text}`} onClick={run(() => del(`/tasks/checklist/${c.id}`))}><Icon name="x" className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (item.trim()) run(async () => { await post(`/tasks/${task.id}/checklist`, { text: item }); setItem(''); })(); }}>
          <input className="field" value={item} onChange={(e) => setItem(e.target.value)} placeholder="Add a checklist item" maxLength={200} />
          <button className="btn-outline shrink-0">Add</button>
        </form>
      </section>

      {!task.parentId && (
        <section>
          <h3 className="mb-2 text-sm font-bold">Subtasks</h3>
          <ul className="space-y-1">
            {task.subtasks.map((s) => <SubtaskLine key={s.id} s={s} />)}
          </ul>
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (sub.trim()) run(async () => { await post('/tasks', { title: sub, parentId: task.id, projectId: task.projectId, categoryId: task.categoryId }); setSub(''); })(); }}>
            <input className="field" value={sub} onChange={(e) => setSub(e.target.value)} placeholder="Break it into a smaller step" maxLength={200} />
            <button className="btn-outline shrink-0">Add</button>
          </form>
        </section>
      )}
    </div>
  );
}

function SubtaskLine({ s }: { s: TaskRef }) {
  const complete = useCompleteTask();
  const done = s.status === 'DONE';
  return (
    <li className="flex items-center gap-2">
      <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={done} disabled={done || complete.isPending} onChange={() => complete.mutate({ id: s.id })} aria-label={`Complete ${s.title}`} />
      <span className={clsx('text-sm', done && 'text-muted line-through')}>{s.title}</span>
    </li>
  );
}

/** Prerequisites → this task → dependents, so the chain is visible at a glance. */
function DependencyFlow({ task }: { task: Task }) {
  const refresh = useRefreshAll();
  if (task.prerequisites.length === 0 && task.dependents.length === 0) return <p className="text-sm text-muted">No dependencies. Add a prerequisite to keep this task blocked until it is done.</p>;
  const node = (t: TaskRef, removable?: boolean) => (
    <div key={t.id} className={clsx('flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs', t.status === 'DONE' ? 'border-ok/50 text-muted line-through' : 'border-line')}>
      <span className="max-w-[10rem] truncate">{t.title}</span>
      {removable && <button className="text-muted hover:text-danger" aria-label={`Remove prerequisite ${t.title}`} onClick={async () => { await del(`/tasks/${task.id}/dependencies/${t.id}`); refresh(); }}><Icon name="x" className="h-3 w-3" /></button>}
    </div>
  );
  return (
    <div className="flex flex-wrap items-center gap-3 overflow-x-auto rounded-xl bg-sunken/60 p-3">
      {task.prerequisites.length > 0 && <div className="flex flex-col gap-1.5">{task.prerequisites.map((p) => node(p, true))}</div>}
      {task.prerequisites.length > 0 && <span className="text-muted" aria-label="then">→</span>}
      <div className={clsx('rounded-lg border-2 px-3 py-2 text-sm font-semibold', task.blocked ? 'border-brass' : 'border-accent')}>
        {task.title}{task.blocked && <span className="ml-2 text-xs font-normal text-brass">blocked</span>}
      </div>
      {task.dependents.length > 0 && <span className="text-muted" aria-label="then">→</span>}
      {task.dependents.length > 0 && <div className="flex flex-col gap-1.5">{task.dependents.map((d) => node(d))}</div>}
    </div>
  );
}
