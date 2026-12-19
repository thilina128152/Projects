import { prisma } from '../db.js';
import { addDays, dayKey } from '../lib/dates.js';
import { ACHIEVEMENTS, unlockedKeys, type Stats } from './achievements.js';
import { estimationAccuracy } from './estimation.js';
import { levelFromXp } from './xp.js';
import { currentStreak } from './scoring.js';

export async function getStreak(userId: string, tz: string) {
  const events = await prisma.xpEvent.findMany({ where: { userId, amount: { gt: 0 }, reason: 'task' }, select: { createdAt: true } });
  const keys = new Set(events.map((e) => dayKey(e.createdAt, tz)));
  const today = dayKey(new Date(), tz);
  return { streak: currentStreak(keys, today, (k) => addDays(k, -1)), activeToday: keys.has(today) };
}

export async function collectStats(userId: string, tz: string): Promise<Stats> {
  const [user, done, focus, dependent] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { xp: true } }),
    prisma.task.findMany({ where: { userId, status: 'DONE' }, select: { priority: true, estimateMinutes: true, actualMinutes: true } }),
    prisma.focusSession.aggregate({ where: { userId }, _sum: { focusedSeconds: true } }),
    prisma.task.count({ where: { userId, status: 'DONE', dependencies: { some: {} } } }),
  ]);
  const accurate = done.filter((t) => {
    if (!t.estimateMinutes || !t.actualMinutes) return false;
    return estimationAccuracy([{ estimate: t.estimateMinutes, actual: t.actualMinutes }]).accuracyPercent! >= 80;
  }).length;
  return {
    completed: done.length,
    streak: (await getStreak(userId, tz)).streak,
    focusMinutesTotal: Math.floor((focus._sum.focusedSeconds ?? 0) / 60),
    criticalDone: done.filter((t) => t.priority === 'CRITICAL').length,
    accurateEstimates: accurate,
    level: levelFromXp(user.xp),
    dependencyChainsDone: dependent,
  };
}

/** Unlocks any newly earned achievements and returns them. */
export async function syncAchievements(userId: string, tz: string) {
  const stats = await collectStats(userId, tz);
  const have = new Set((await prisma.userAchievement.findMany({ where: { userId }, select: { key: true } })).map((a) => a.key));
  const fresh = unlockedKeys(stats).filter((k) => !have.has(k));
  if (fresh.length) await prisma.userAchievement.createMany({ data: fresh.map((key) => ({ userId, key })), skipDuplicates: true });
  return ACHIEVEMENTS.filter((a) => fresh.includes(a.key)).map(({ key, name, description }) => ({ key, name, description }));
}
