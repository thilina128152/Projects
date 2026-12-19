import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth';
import { useTodos } from '../lib/useTodos';
import { PlusIcon } from '../components/TaskIcons';
import { TaskList } from '../components/TaskList';
import { displayDay, localDay, recentDays, taskSections } from '../lib/taskDates';

function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function SimpleTasksPage() {
  const { logout } = useAuth();
  const { tasks, loading, loadFailed, busy, error, addTask, toggleTask, editTask, deleteTask, undo, undoDelete, dismissUndo, reload } = useTodos();
  const [title, setTitle] = useState('');
  const [today, setToday] = useState(() => localDay(new Date()));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState('');
  const sections = taskSections(tasks, today);
  const allTasks = selectedDay === null && selectedMonth === '';
  const showToday = allTasks || selectedDay === today;
  const completed = sections.completed.filter((group) => {
    if (selectedDay) return group.day === selectedDay;
    if (selectedMonth) return group.day?.startsWith(selectedMonth);
    return true;
  });
  const months = Array.from(new Set(sections.completed.flatMap(({ day }) => day ? [day.slice(0, 7)] : [])));
  const actions = { busy, onToggle: toggleTask, onDelete: deleteTask, onEdit: editTask };

  function chooseDay(day: string | null) {
    setSelectedMonth('');
    setSelectedDay(day);
  }

  useEffect(() => {
    const timer = window.setInterval(() => setToday(localDay(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => dismissUndo(), 10_000);
    return () => window.clearTimeout(timer);
  }, [undo, dismissUndo]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || busy) return;

    const added = await addTask(title.trim());
    if (added) {
      setTitle('');
      chooseDay(null);
    }
  }

  return (
    <main className="tasks-page">
      <header className="page-header">
        <h1>My tasks</h1>
        <button className="text-button" onClick={logout}>Sign out</button>
      </header>

      <div className="recent-days" role="group" aria-label="Recent days">
        <button type="button" aria-pressed={allTasks} onClick={() => chooseDay(null)}>
          All tasks
        </button>
        {recentDays(today).map(({ day, label }) => (
          <button key={day} type="button" aria-pressed={selectedDay === day} onClick={() => chooseDay(day)}>
            {label}
          </button>
        ))}
      </div>

      <details className="history-picker">
        <summary>Older history</summary>
        <div className="history-fields">
          <label>Month
            <select value={selectedMonth} onChange={(event) => {
              setSelectedDay(null);
              setSelectedMonth(event.target.value);
            }}>
              <option value="">Choose a month</option>
              {months.map((month) => <option key={month} value={month}>
                {monthLabel(month)}
              </option>)}
            </select>
          </label>
          <label>Specific date
            <input type="date" max={today} value={selectedDay ?? ''}
              onChange={(event) => chooseDay(event.target.value || null)} />
          </label>
        </div>
      </details>

      <form className="task-form" onSubmit={handleSubmit}>
        <label className="screen-reader-only" htmlFor="new-task">New task</label>
        <input id="new-task" placeholder="Add a task…" value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200} disabled={busy} autoComplete="off" />
        <button className="primary-button" disabled={busy || !title.trim()}>
          <PlusIcon /> {busy ? 'Wait…' : 'Add'}
        </button>
      </form>

      {error && <p className="error-message" role="alert">{error}</p>}
      {undo && <div className="undo-bar">
        <span role="status">Task deleted</span>
        <button type="button" className="text-button" onClick={undoDelete} disabled={busy}>Undo</button>
      </div>}
      {loading && <p className="page-message">Loading…</p>}
      {loadFailed && (
        <div className="page-message" role="alert">
          <p>Could not load your tasks.</p>
          <button className="text-button" onClick={() => reload()}>Try again</button>
        </div>
      )}
      {!loading && !loadFailed && allTasks && tasks.length === 0 && (
        <div className="empty-list">
          <p>No tasks yet</p>
        </div>
      )}
      {!loading && !loadFailed && selectedMonth && completed.length === 0 && (
        <p className="page-message" role="status">No tasks completed that month.</p>
      )}
      {!loading && !loadFailed && selectedDay && completed.length === 0 && (
        <p className="page-message" role="status">
          {selectedDay === today ? 'No tasks completed today.' : `No tasks completed on ${displayDay(selectedDay)}.`}
        </p>
      )}

      {showToday && sections.today.length > 0 && (
        <section className="task-section" aria-labelledby="today-heading">
          <h2 id="today-heading">Today</h2>
          <TaskList tasks={sections.today} {...actions} showDates />
        </section>
      )}
      {allTasks && sections.upcoming.length > 0 && (
        <section className="task-section" aria-labelledby="upcoming-heading">
          <h2 id="upcoming-heading">Upcoming</h2>
          {sections.upcoming.map((group) => (
            <div className="task-day" key={group.day}>
              <h3>{displayDay(group.day)}</h3>
              <TaskList tasks={group.tasks} {...actions} />
            </div>
          ))}
        </section>
      )}
      {completed.length > 0 && (
        <section className="task-section" aria-labelledby="completed-heading">
          <h2 id="completed-heading">{selectedMonth ? `Completed in ${monthLabel(selectedMonth)}` : 'Completed'}</h2>
          {completed.map((group) => (
            <div className="task-day" key={group.day ?? 'unknown-date'}>
              <h3>{displayDay(group.day)}</h3>
              <TaskList tasks={group.tasks} {...actions} />
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
