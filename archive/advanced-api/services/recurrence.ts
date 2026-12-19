export type Recurrence = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export function nextDueDate(due: Date, rule: Recurrence, every = 1, timezone = 'UTC'): Date | null {
  if (rule === 'NONE') return null;
  const localParts = (date: Date) => {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'), date.getUTCMilliseconds());
  };
  const d = new Date(localParts(due));
  if (rule === 'DAILY') d.setUTCDate(d.getUTCDate() + every);
  else if (rule === 'WEEKLY') d.setUTCDate(d.getUTCDate() + 7 * every);
  else {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + every);
    const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, lastDay));
  }
  const wallTime = d.getTime();
  let instant = wallTime;
  for (let i = 0; i < 4; i++) {
    const correction = wallTime - localParts(new Date(instant));
    if (correction === 0) break;
    instant += correction;
  }
  return new Date(instant);
}
