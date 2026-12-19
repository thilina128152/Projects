import type { Priority, Task } from './types';

export const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const PRIORITY_LABEL: Record<Priority, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' };
export const PRIORITY_CLASS: Record<Priority, string> = {
  LOW: 'bg-sunken text-muted',
  MEDIUM: 'bg-accent/15 text-accent',
  HIGH: 'bg-brass/20 text-brass',
  CRITICAL: 'bg-danger/15 text-danger',
};
export const ENERGY_LABEL = { LOW: 'Low energy', MEDIUM: 'Medium energy', HIGH: 'High energy' } as const;
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let displayTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const setDisplayTimezone = (timezone: string) => { displayTimezone = timezone; };
export const getDisplayTimezone = () => displayTimezone;

export function fmtMinutes(m: number | null | undefined): string {
  if (m == null) return '–';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export const dayKey = (d: Date | string) => {
  const date = typeof d === 'string' ? new Date(d) : d;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: displayTimezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
};

export function dueLabel(iso: string | null): { text: string; overdue: boolean } | null {
  if (!iso) return null;
  const today = dayKey(new Date());
  const key = dayKey(iso);
  const diff = Math.round((Date.parse(`${key}T12:00:00`) - Date.parse(`${today}T12:00:00`)) / 86_400_000);
  if (diff < 0) return { text: diff === -1 ? 'Yesterday' : `${-diff} days overdue`, overdue: true };
  if (diff === 0) return { text: 'Today', overdue: false };
  if (diff === 1) return { text: 'Tomorrow', overdue: false };
  return { text: new Date(iso).toLocaleDateString(undefined, { timeZone: displayTimezone, month: 'short', day: 'numeric' }), overdue: false };
}

/** <input type="datetime-local"> value from an ISO string, and back. */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: displayTimezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${dayKey(d)}T${get('hour')}:${get('minute')}`;
};
export const fromLocalInput = (v: string): string | null => {
  if (!v) return null;
  const wallTime = Date.parse(`${v}:00Z`);
  let instant = wallTime;
  for (let i = 0; i < 4; i++) {
    const shown = toLocalInput(new Date(instant).toISOString());
    const correction = wallTime - Date.parse(`${shown}:00Z`);
    if (!correction) return new Date(instant).toISOString();
    instant += correction;
  }
  throw new Error('This time does not exist in your timezone. Choose another time.');
};

export const isOverdue = (t: Task) => t.status !== 'DONE' && !!t.dueDate && dayKey(t.dueDate) < dayKey(new Date());

/** End of today as a datetime-local value. */
export const fmtLocalDefault = () => `${dayKey(new Date())}T18:00`;
