import type { Todo } from './useTodos';

export function localDay(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function tomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return localDay(date);
}

export function recentDays(today: string) {
  const date = new Date(`${today}T12:00:00`);
  return Array.from({ length: 7 }, (_, index) => {
    const day = localDay(date);
    const label = index === 0 ? 'Today' : index === 1 ? 'Yesterday'
      : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    date.setDate(date.getDate() - 1);
    return { day, label };
  });
}

export function recentMonths(today: string) {
  const date = new Date(`${today.slice(0, 7)}-01T12:00:00`);
  return Array.from({ length: 12 }, () => {
    const month = localDay(date).slice(0, 7);
    date.setMonth(date.getMonth() - 1);
    return month;
  });
}

export function displayDay(day: string | null) {
  if (!day) return 'Date unavailable';
  if (day === localDay(new Date())) return 'Today';
  // Calendar dates are displayed as-is, with no timezone shift.
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

function groupByDay(tasks: Todo[], dayOf: (task: Todo) => string | null) {
  const groups = new Map<string | null, Todo[]>();
  for (const task of tasks) {
    const day = dayOf(task);
    const group = groups.get(day) ?? [];
    group.push(task);
    groups.set(day, group);
  }
  return Array.from(groups, ([day, tasks]) => ({ day, tasks }));
}

export function taskSections(tasks: Todo[], today = localDay(new Date())) {
  const open = tasks.filter((task) => !task.done);
  const dueNow = open.filter((task) => !task.date || task.date <= today);
  const future = open.filter((task) => task.date && task.date > today);
  const finished = tasks.filter((task) => task.done);

  return {
    today: dueNow,
    upcoming: groupByDay(future, (task) => task.date)
      .sort((a, b) => (a.day ?? '').localeCompare(b.day ?? '')),
    completed: groupByDay(finished, (task) => task.completedAt ? localDay(new Date(task.completedAt)) : null)
      .sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '')),
  };
}
