import { useEffect, useState, type FormEvent } from 'react';
import { useTodos } from '../lib/useTodos';
import { PlusIcon } from '../components/TaskIcons';
import { TaskList } from '../components/TaskList';
import { displayDay, localDay, recentDays, recentMonths, taskSections } from '../lib/taskDates';

function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function SimpleTasksPage({ onOpenProjects }: { onOpenProjects: () => void }) {
  const { tasks, loading, loadFailed, busy, error, addTask, toggleTask, editTask, deleteTask, undo, undoDelete, dismissUndo, reload } = useTodos();
  const [title, setTitle] = useState('');
  const [search, setSearch] = useState('');
  const [today, setToday] = useState(() => localDay(new Date()));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState('');
  const searchTerm = search.trim().toLocaleLowerCase();
  const matchingTasks = searchTerm ? tasks.filter((task) => task.title.toLocaleLowerCase().includes(searchTerm)) : tasks;
  const dashboard = taskSections(tasks, today);
  const sections = searchTerm ? taskSections(matchingTasks, today) : dashboard;
  const doneToday = dashboard.completed.find(({ day }) => day === today)?.tasks.length ?? 0;
  const upcomingTasks = dashboard.upcoming.flatMap(({ tasks }) => tasks).slice(0, 3);
  const allTasks = selectedDay === null && selectedMonth === '';
  const showToday = allTasks || selectedDay === today;
  const completed = sections.completed.filter((group) => {
    if (selectedDay) return group.day === selectedDay;
    if (selectedMonth) return group.day?.startsWith(selectedMonth);
    return true;
  });
  const months = [...new Set([
    ...recentMonths(today),
    ...dashboard.completed.flatMap(({ day }) => day ? [day.slice(0, 7)] : []),
    ...(selectedMonth ? [selectedMonth] : []),
  ])].sort().reverse();
  const actions = { busy, today, onToggle: toggleTask, onDelete: deleteTask, onEdit: editTask };

  function chooseDay(day: string | null) {
    setSearch('');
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
    <main className="tasks-page dashboard-page">
      <header className="page-header">
        <h1>My tasks</h1>
        <time dateTime={today}>{new Date(`${today}T12:00:00`).toLocaleDateString(undefined, {
          weekday: 'long', month: 'long', day: 'numeric',
        })}</time>
      </header>

      <div className="dashboard-layout">
        <aside className="dashboard-left" aria-label="Task navigation">
          <button type="button" className="projects-entry" onClick={onOpenProjects}>
            <span className="projects-entry-illustration" aria-hidden="true"><span>✓</span></span>
            <span className="projects-entry-label">
              <strong>Projects</strong>
              <span>Import a plan and track its progress</span>
            </span>
            <span className="projects-entry-chevron" aria-hidden="true" />
          </button>
          <section className="dashboard-card" aria-labelledby="history-heading">
            <h2 id="history-heading">Task history</h2>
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
                    setSearch('');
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
          </section>
        </aside>

        <div className="dashboard-main">
          <form className="task-form" onSubmit={handleSubmit}>
            <label className="screen-reader-only" htmlFor="new-task">New task</label>
            <input id="new-task" placeholder="Add a task…" value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200} disabled={busy} autoComplete="off" />
            <button className="primary-button" disabled={busy || !title.trim()}>
              <PlusIcon /> {busy ? 'Wait…' : 'Add'}
            </button>
          </form>

          <label className="screen-reader-only" htmlFor="task-search">Search tasks</label>
          <input id="task-search" type="search" className="task-search" placeholder="Search tasks…"
            value={search} onChange={(event) => {
              setSelectedDay(null);
              setSelectedMonth('');
              setSearch(event.target.value);
            }} />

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
          {!loading && !loadFailed && allTasks && matchingTasks.length === 0 && (
            <div className="empty-list">
              <p>{searchTerm ? 'No matching tasks.' : 'No tasks yet'}</p>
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
        </div>

        <aside className="dashboard-right" aria-label="Task overview">
          <section className="dashboard-card dashboard-today" aria-labelledby="overview-heading">
            <h2 id="overview-heading">Today at a glance</h2>
            {loading || loadFailed ? <p>{loading ? 'Loading tasks…' : 'Task totals unavailable.'}</p> :
              <dl className="dashboard-stats">
                <div><dt>Open</dt><dd>{dashboard.today.length}</dd></div>
                <div><dt>Completed</dt><dd>{doneToday}</dd></div>
              </dl>}
          </section>
          <section className="dashboard-card" aria-labelledby="next-dates-heading">
            <h2 id="next-dates-heading">Coming up</h2>
            {loading || loadFailed ? <p>{loading ? 'Loading tasks…' : 'Upcoming tasks unavailable.'}</p> :
              upcomingTasks.length ? <ul className="dashboard-upcoming">{upcomingTasks.map((task) => (
                <li key={task.id}><span>{task.title}</span><time dateTime={task.date ?? undefined}>{displayDay(task.date)}</time></li>
              ))}</ul> : <p>No tasks scheduled ahead.</p>}
          </section>
        </aside>
      </div>
    </main>
  );
}
