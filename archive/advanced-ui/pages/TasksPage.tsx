import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { useMutation } from '@tanstack/react-query';
import { post } from '../lib/api';
import { PRIORITIES, PRIORITY_LABEL, WEEKDAYS, dayKey, fromLocalInput } from '../lib/format';
import { errorMessage, useCompleteTask, useNamed, useRefreshAll, useTasks } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { QueryError } from '../components/QueryError';
import type { Priority, Status, Task } from '../lib/types';
import { Icon } from '../components/Icon';
import { TaskModal } from '../components/TaskModal';
import { TaskMeta, TaskRow } from '../components/TaskItem';

type View = 'list' | 'board' | 'calendar';
const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'list', label: 'List', icon: 'list' }, { id: 'board', label: 'Board', icon: 'board' }, { id: 'calendar', label: 'Calendar', icon: 'calendar' },
];

export function TasksPage() {
  const [view, setView] = useState<View>('list');
  const [q, setQ] = useState('');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [projectId, setProjectId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tagId, setTagId] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [sort, setSort] = useState('position');
  const [modal, setModal] = useState<{ task?: Task; defaults?: { dueDate?: string; status?: Status } } | null>(null);

  const projects = useNamed('projects');
  const categories = useNamed('categories');
  const tags = useNamed('tags');

  const params: Record<string, string> = { sort, ...((sort === 'priority' || sort === 'createdAt') && { dir: 'desc' }), ...(q.trim() && { q: q.trim() }), ...(priority && { priority }), ...(projectId && { projectId }), ...(categoryId && { categoryId }), ...(tagId && { tagId }) };
  const { data: tasks = [], isLoading, isError, refetch } = useTasks(params);
  const visible = useMemo(() => (showDone || view === 'board' ? tasks : tasks.filter((t) => t.status !== 'DONE')), [tasks, showDone, view]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Tasks</h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-line p-0.5" role="tablist" aria-label="View">
            {VIEWS.map((v) => (
              <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)} className={clsx('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium', view === v.id ? 'bg-sunken text-ink' : 'text-muted hover:text-ink')}>
                <Icon name={v.icon} className="h-4 w-4" />{v.label}
              </button>
            ))}
          </div>
          <button className="btn-primary" onClick={() => setModal({})}><Icon name="plus" className="h-4 w-4" />New task</button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        <input className="field !w-56" type="search" placeholder="Search tasks" aria-label="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field !w-auto" aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority | '')}>
          <option value="">Any priority</option>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </select>
        <select className="field !w-auto" aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">All projects</option>{projects.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="field !w-auto" aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">All categories</option>{categories.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="field !w-auto" aria-label="Tag" value={tagId} onChange={(e) => setTagId(e.target.value)}>
          <option value="">All tags</option>{tags.data?.map((p) => <option key={p.id} value={p.id}>#{p.name}</option>)}
        </select>
        {view === 'list' && (
          <>
            <select className="field !w-auto" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="position">Manual order</option><option value="dueDate">Due date</option><option value="priority">Priority</option><option value="createdAt">Newest</option><option value="title">Title</option>
            </select>
            <label className="flex items-center gap-2 px-1 text-sm text-muted"><input type="checkbox" className="accent-[rgb(var(--accent))]" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show completed</label>
          </>
        )}
      </div>

      {isError ? <QueryError retry={refetch} message="Could not load your tasks." /> : isLoading ? <p className="text-muted">Loading tasks…</p> : view === 'list' ? (
        <ListView tasks={visible} onOpen={(t) => setModal({ task: t })} />
      ) : view === 'board' ? (
        <BoardView tasks={visible} onOpen={(t) => setModal({ task: t })} onAdd={(status) => setModal({ defaults: { status } })} />
      ) : (
        <CalendarView tasks={visible} onOpen={(t) => setModal({ task: t })} onAdd={(d) => setModal({ defaults: { dueDate: d } })} />
      )}

      {modal && <TaskModal task={modal.task} defaults={modal.defaults} onClose={() => setModal(null)} />}
    </div>
  );
}

function ListView({ tasks, onOpen }: { tasks: Task[]; onOpen: (t: Task) => void }) {
  if (tasks.length === 0) return <div className="card p-10 text-center text-muted">No tasks match. Create one with “New task”.</div>;
  return <div className="card divide-y divide-line/60 p-2">{tasks.map((t) => <TaskRow key={t.id} task={t} onOpen={onOpen} />)}</div>;
}

const COLUMNS: { status: Status; label: string }[] = [{ status: 'TODO', label: 'To do' }, { status: 'IN_PROGRESS', label: 'In progress' }, { status: 'DONE', label: 'Done' }];

function BoardView({ tasks, onOpen, onAdd }: { tasks: Task[]; onOpen: (t: Task) => void; onAdd: (s: Status) => void }) {
  const toast = useToast();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const refresh = useRefreshAll();
  const complete = useCompleteTask();
  const [dragging, setDragging] = useState<Task | null>(null);
  const move = useMutation({
    mutationFn: (v: { id: string; status: Status; position: number }) => post('/tasks/reorder', { items: [v] }),
    onSuccess: refresh,
    onError: (error) => toast({ kind: 'error', title: 'Could not move the task', body: errorMessage(error) }),
  });

  const topLevel = tasks.filter((t) => !t.parentId);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const task = topLevel.find((t) => t.id === e.active.id);
    const target = e.over?.id as Status | undefined;
    if (!task || !target || task.status === target) return;
    if (target === 'DONE') return complete.mutate({ id: task.id });
    if (task.status === 'DONE') return; // reopening happens via the checkbox, so XP rules stay consistent
    const last = Math.max(0, ...topLevel.filter((t) => t.status === target).map((t) => t.position));
    move.mutate({ id: task.id, status: target, position: last + 1 });
  };

  return (
    <DndContext sensors={sensors} onDragStart={(e) => setDragging(topLevel.find((t) => t.id === e.active.id) ?? null)} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="grid gap-4 md:grid-cols-3">
        {COLUMNS.map((c) => <Column key={c.status} {...c} tasks={topLevel.filter((t) => t.status === c.status)} onOpen={onOpen} onAdd={() => onAdd(c.status)} />)}
      </div>
      <DragOverlay>{dragging && <div className="card w-72 p-3 shadow-xl"><p className="text-sm font-medium">{dragging.title}</p></div>}</DragOverlay>
    </DndContext>
  );
}

function Column({ status, label, tasks, onOpen, onAdd }: { status: Status; label: string; tasks: Task[]; onOpen: (t: Task) => void; onAdd: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} aria-label={label} className={clsx('rounded-xl border p-3 transition-colors', isOver ? 'border-accent bg-accent/5' : 'border-line bg-sunken/50')}>
      <div className="mb-3 flex items-center justify-between px-1">
        <h2 className="text-sm font-bold">{label} <span className="font-normal text-muted">{tasks.length}</span></h2>
        {status !== 'DONE' && <button className="btn-ghost !p-1" onClick={onAdd} aria-label={`Add task to ${label}`}><Icon name="plus" className="h-4 w-4" /></button>}
      </div>
      <div className="space-y-2">
        {tasks.map((t) => <BoardCard key={t.id} task={t} onOpen={onOpen} />)}
        {tasks.length === 0 && <p className="px-1 py-6 text-center text-sm text-muted">{status === 'DONE' ? 'Drop a task here to complete it.' : 'Nothing here.'}</p>}
      </div>
    </section>
  );
}

function BoardCard({ task, onOpen }: { task: Task; onOpen: (t: Task) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, disabled: task.status === 'DONE' });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} onClick={() => onOpen(task)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(task)}
      className={clsx('card cursor-grab p-3 active:cursor-grabbing', isDragging && 'opacity-40', task.status === 'DONE' && 'opacity-70')}>
      <p className={clsx('text-sm font-medium', task.status === 'DONE' && 'line-through')}>{task.title}</p>
      <TaskMeta task={task} />
    </div>
  );
}

function CalendarView({ tasks, onOpen, onAdd }: { tasks: Task[]; onOpen: (t: Task) => void; onAdd: (dueIso: string) => void }) {
  const [cursor, setCursor] = useState(() => new Date(`${dayKey(new Date()).slice(0, 7)}-01T12:00:00`));
  const cellKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const cells = Array.from({ length: Math.ceil((first.getDay() + new Date(year, month + 1, 0).getDate()) / 7) * 7 }, (_, i) => new Date(year, month, i - first.getDay() + 1));
  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of tasks) if (t.dueDate) { const k = dayKey(t.dueDate); m.set(k, [...(m.get(k) ?? []), t]); }
    return m;
  }, [tasks]);
  const unscheduled = tasks.filter((t) => !t.dueDate && t.status !== 'DONE');
  const today = dayKey(new Date());
  const shift = (n: number) => setCursor(new Date(year, month + n, 1));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button className="btn-outline" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
        <h2 className="w-44 text-center text-lg font-bold">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
        <button className="btn-outline" onClick={() => shift(1)} aria-label="Next month">›</button>
        <button className="btn-ghost" onClick={() => setCursor(new Date(`${dayKey(new Date()).slice(0, 7)}-01T12:00:00`))}>Today</button>
      </div>
      <div className="overflow-x-auto">
        <div className="card grid min-w-[44rem] grid-cols-7 overflow-hidden">
          {WEEKDAYS.map((d) => <div key={d} className="border-b border-line bg-sunken/50 px-2 py-1.5 text-xs font-semibold text-muted">{d}</div>)}
          {cells.map((d) => {
            const k = cellKey(d);
            const items = byDay.get(k) ?? [];
            return (
              <div key={k} className={clsx('min-h-[6.5rem] border-b border-r border-line/60 p-1.5', d.getMonth() !== month && 'bg-sunken/40 text-muted')}>
                <button className={clsx('mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold hover:bg-sunken', k === today && 'bg-accent text-accent-ink hover:bg-accent')}
                  onClick={() => onAdd(fromLocalInput(`${k}T18:00`)!)} aria-label={`Add task on ${d.toDateString()}`}>{d.getDate()}</button>
                <div className="space-y-0.5">
                  {items.slice(0, 3).map((t) => (
                    <button key={t.id} onClick={() => onOpen(t)} className={clsx('block w-full truncate rounded px-1.5 py-0.5 text-left text-xs', t.status === 'DONE' ? 'bg-sunken text-muted line-through' : 'bg-accent/15 text-ink hover:bg-accent/25')}>{t.title}</button>
                  ))}
                  {items.length > 3 && <p className="px-1 text-xs text-muted">+{items.length - 3} more</p>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {unscheduled.length > 0 && (
        <section className="card p-4"><h3 className="mb-2 text-sm font-bold">No due date</h3>
          <div className="flex flex-wrap gap-2">{unscheduled.map((t) => <button key={t.id} className="rounded-lg border border-line px-2.5 py-1 text-sm hover:bg-sunken" onClick={() => onOpen(t)}>{t.title}</button>)}</div>
        </section>
      )}
    </div>
  );
}
