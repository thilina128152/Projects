import { dayKey, weekdayOf } from '../lib/dates.js';

export interface PTask {
  id: string;
  title: string;
  postponeCount: number;
  estimateMinutes: number | null;
  subtaskCount: number;
  priority: string;
  categoryName: string | null;
  overdue: boolean;
}

export interface Flagged {
  taskId: string;
  title: string;
  postponeCount: number;
  severity: 'watch' | 'high';
  suggestion: string;
}

export interface ProcrastinationReport {
  flagged: Flagged[];
  postponesByWeekday: number[];
  mostPostponedWeekday: number | null;
  unfinishedByPriority: Record<string, number>;
  unfinishedByCategory: { name: string; count: number }[];
  insights: string[];
}

const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

export function suggestionFor(t: Pick<PTask, 'postponeCount' | 'estimateMinutes' | 'subtaskCount'>): string {
  if (t.subtaskCount === 0 && (t.estimateMinutes ?? 0) >= 60) return 'This is a big one. Break it into steps of 25 minutes or less.';
  if (t.subtaskCount === 0 && t.postponeCount >= 3) return 'Split it up and commit to just the first small step today.';
  if (t.subtaskCount > 0 && t.postponeCount >= 3) return 'Start with the first unfinished subtask and work on it for 10 minutes.';
  return 'Pick a realistic new date, or drop it if it no longer matters.';
}

export function detectProcrastination(openTasks: PTask[], postponeEvents: { createdAt: Date }[], tz = 'UTC'): ProcrastinationReport {
  const flagged: Flagged[] = openTasks
    .filter((t) => t.postponeCount >= 2)
    .sort((a, b) => b.postponeCount - a.postponeCount)
    .map((t) => ({
      taskId: t.id,
      title: t.title,
      postponeCount: t.postponeCount,
      severity: t.postponeCount >= 4 ? 'high' : 'watch',
      suggestion: suggestionFor(t),
    }));

  const postponesByWeekday = Array<number>(7).fill(0);
  for (const e of postponeEvents) postponesByWeekday[weekdayOf(dayKey(e.createdAt, tz))]++;
  const max = Math.max(...postponesByWeekday);
  const mostPostponedWeekday = max >= 3 ? postponesByWeekday.indexOf(max) : null;

  const unfinished = openTasks.filter((t) => t.overdue || t.postponeCount >= 2);
  const unfinishedByPriority: Record<string, number> = {};
  const cat = new Map<string, number>();
  for (const t of unfinished) {
    unfinishedByPriority[t.priority] = (unfinishedByPriority[t.priority] ?? 0) + 1;
    const name = t.categoryName ?? 'Uncategorised';
    cat.set(name, (cat.get(name) ?? 0) + 1);
  }
  const unfinishedByCategory = [...cat].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

  const insights: string[] = [];
  if (mostPostponedWeekday !== null) insights.push(`You postpone most tasks on ${WEEKDAYS[mostPostponedWeekday]}. Plan lighter work for those days.`);
  if (unfinishedByCategory[0] && unfinishedByCategory[0].count >= 2) {
    insights.push(`Most of your stuck tasks are in "${unfinishedByCategory[0].name}".`);
  }
  const bigAndStuck = flagged.filter((f) => f.suggestion.startsWith('This is a big one')).length;
  if (bigAndStuck > 0) insights.push(`${bigAndStuck} stuck task${bigAndStuck > 1 ? 's are large and have' : ' is large and has'} no subtasks.`);

  return { flagged, postponesByWeekday, mostPostponedWeekday, unfinishedByPriority, unfinishedByCategory, insights };
}
