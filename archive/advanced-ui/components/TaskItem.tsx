import clsx from 'clsx';
import type { Task } from '../lib/types';
import { PRIORITY_CLASS, PRIORITY_LABEL, dueLabel, fmtMinutes } from '../lib/format';
import { useCompleteTask, useReopenTask } from '../lib/hooks';
import { Icon } from './Icon';

export function PriorityBadge({ p }: { p: Task['priority'] }) {
  return <span className={clsx('rounded-md px-1.5 py-0.5 text-xs font-semibold', PRIORITY_CLASS[p])}>{PRIORITY_LABEL[p]}</span>;
}

export function TaskCheck({ task }: { task: Task }) {
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const done = task.status === 'DONE';
  const blockedMessage = task.subtasks.some((s) => s.status !== 'DONE') ? 'Finish the subtasks first' : 'Finish the prerequisite tasks first';
  return (
    <button
      onClick={(e) => { e.stopPropagation(); done ? reopen.mutate(task.id) : complete.mutate({ id: task.id }); }}
      disabled={task.blocked || complete.isPending || reopen.isPending}
      aria-label={task.blocked ? blockedMessage : done ? 'Mark as not done' : 'Mark as done'}
      title={task.blocked ? blockedMessage : undefined}
      className={clsx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors disabled:cursor-not-allowed',
        done ? 'border-accent bg-accent text-accent-ink' : task.blocked ? 'border-line bg-sunken text-muted' : 'border-muted/60 hover:border-accent')}
    >
      {done && <Icon name="check" className="h-3.5 w-3.5" />}
      {!done && task.blocked && <Icon name="lock" className="h-3 w-3" />}
    </button>
  );
}

export function TaskMeta({ task }: { task: Task }) {
  const due = dueLabel(task.dueDate);
  const doneSubs = task.subtasks.filter((s) => s.status === 'DONE').length;
  const doneCheck = task.checklistItems.filter((c) => c.done).length;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      <PriorityBadge p={task.priority} />
      {due && task.status !== 'DONE' && <span className={clsx(due.overdue && 'font-semibold text-danger')}>{due.text}</span>}
      {task.estimateMinutes && <span>{fmtMinutes(task.estimateMinutes)}</span>}
      {task.subtasks.length > 0 && <span>{doneSubs}/{task.subtasks.length} subtasks</span>}
      {task.checklistItems.length > 0 && <span>{doneCheck}/{task.checklistItems.length} checked</span>}
      {task.postponeCount > 0 && task.status !== 'DONE' && <span className="text-brass">Postponed {task.postponeCount}×</span>}
      {task.blocked && <span className="inline-flex items-center gap-1"><Icon name="link" className="h-3 w-3" />Waiting on {task.prerequisites.filter((p) => p.status !== 'DONE').length + task.subtasks.filter((s) => s.status !== 'DONE').length} unfinished tasks</span>}
      {task.project && <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: task.project.color }} />{task.project.name}</span>}
      {task.tags.map((t) => <span key={t.id} className="rounded bg-sunken px-1.5 py-0.5">#{t.name}</span>)}
    </div>
  );
}

export function TaskRow({ task, onOpen, extra }: { task: Task; onOpen: (t: Task) => void; extra?: React.ReactNode }) {
  return (
    <div className="group flex gap-3 rounded-xl border border-transparent px-3 py-2.5 hover:border-line hover:bg-sunken/60">
      <TaskCheck task={task} />
      <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(task)}>
        <span className={clsx('block truncate text-sm font-medium', task.status === 'DONE' && 'text-muted line-through')}>{task.title}</span>
        <TaskMeta task={task} />
      </button>
      {extra}
    </div>
  );
}
