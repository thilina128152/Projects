import { useState, type FormEvent } from 'react';
import type { Todo } from '../lib/useTodos';
import { displayDay } from '../lib/taskDates';
import { TrashIcon } from './TaskIcons';

interface Props {
  tasks: Todo[];
  busy: boolean;
  onToggle: (task: Todo) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string, title: string, date: string | null) => Promise<boolean>;
  showDates?: boolean;
}

export function TaskList({ tasks, busy, onToggle, onDelete, onEdit, showDates = false }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');

  function startEdit(task: Todo) {
    setTitle(task.title);
    setDate(task.date ?? '');
    setEditingId(task.id);
  }

  async function saveEdit(event: FormEvent, id: string) {
    event.preventDefault();
    if (busy || !title.trim()) return;
    if (await onEdit(id, title.trim(), date || null)) setEditingId(null);
  }

  return (
    <ul className="task-list" aria-label="Tasks">
      {tasks.map((task) => (
        editingId === task.id ? (
          <li className="task-row" key={task.id}>
            <form className="task-edit" onSubmit={(event) => saveEdit(event, task.id)}>
              <label>Task name <input autoFocus value={title} maxLength={200} required
                disabled={busy} onChange={(event) => setTitle(event.target.value)} /></label>
              <label>Date <input type="date" value={date} disabled={busy}
                onChange={(event) => setDate(event.target.value)} /></label>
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
              {showDates && task.date && <time className="task-date" dateTime={task.date}>{displayDay(task.date)}</time>}
            </span>
          </label>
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
