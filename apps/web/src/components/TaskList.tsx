import { useState, type FormEvent } from 'react';
import type { Todo } from '../lib/useTodos';
import { displayDay, tomorrow } from '../lib/taskDates';
import { TrashIcon } from './TaskIcons';

interface Props {
  tasks: Todo[];
  busy: boolean;
  onToggle: (task: Todo) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string, changes: { title?: string; date?: string | null; weekly?: boolean }) => Promise<boolean>;
  today: string;
  showDates?: boolean;
}

export function TaskList({ tasks, busy, onToggle, onDelete, onEdit, today, showDates = false }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [weekly, setWeekly] = useState(false);

  function startEdit(task: Todo) {
    setTitle(task.title);
    setDate(task.date ?? '');
    setWeekly(task.weekly);
    setEditingId(task.id);
  }

  async function saveEdit(event: FormEvent, task: Todo) {
    event.preventDefault();
    if (busy || !title.trim()) return;
    if (await onEdit(task.id, { title: title.trim(), date: date || null, weekly: weekly === task.weekly ? undefined : weekly })) setEditingId(null);
  }

  return (
    <ul className="task-list" aria-label="Tasks">
      {tasks.map((task) => (
        editingId === task.id ? (
          <li className="task-row" key={task.id}>
            <form className="task-edit" onSubmit={(event) => saveEdit(event, task)}>
              <label>Task name <input autoFocus value={title} maxLength={200} required
                disabled={busy} onChange={(event) => setTitle(event.target.value)} /></label>
              <label>Date <input type="date" value={date} disabled={busy} required={weekly}
                onChange={(event) => setDate(event.target.value)} /></label>
              <label className="repeat-option"><input type="checkbox" checked={weekly} disabled={busy}
                onChange={(event) => setWeekly(event.target.checked)} /> Repeat weekly</label>
              <div className="edit-actions">
                <button type="button" className="text-button" disabled={busy} onClick={() => setEditingId(null)}>Cancel</button>
                <button className="primary-button" disabled={busy || !title.trim()}>Save</button>
              </div>
            </form>
          </li>
        ) : <li className="task-row" key={task.id}>
          <label className="task-label">
            <input className="task-checkbox" type="checkbox" checked={task.done}
              onChange={() => onToggle(task)} disabled={busy}
              aria-label={`${task.done ? 'Mark as not done' : 'Mark as done'}: ${task.title}`} />
            <span className="task-details">
              <span className={task.done ? 'task-title completed' : 'task-title'}>{task.title}</span>
              {task.projectName && <span className="task-project-tag">{task.projectName}</span>}
              {showDates && task.date && <time className="task-date" dateTime={task.date}>{displayDay(task.date)}</time>}
              {task.weekly && !task.done && <span className="task-date">Weekly</span>}
            </span>
          </label>
          {!task.done && task.date && task.date < today && (
            <button type="button" className="text-button task-edit-button" disabled={busy}
              onClick={() => onEdit(task.id, { date: tomorrow() })} aria-label={`Move ${task.title} to tomorrow`}>Tomorrow</button>
          )}
          <button type="button" className="text-button task-edit-button" onClick={() => startEdit(task)}
            disabled={busy} aria-label={`Edit ${task.title}`}>Edit</button>
          <button className="delete-button" onClick={() => onDelete(task.id)}
            disabled={busy} aria-label={`Delete ${task.title}`} title="Delete task">
            <TrashIcon />
          </button>
        </li>
      ))}
    </ul>
  );
}
