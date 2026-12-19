import { Router } from 'express';
import { prisma } from '../db.js';
import { wrap } from '../lib/http.js';
import { ACHIEVEMENTS } from '../services/achievements.js';
import { getStreak } from '../services/gamification.js';
import { levelProgress } from '../services/xp.js';

export const gamificationRouter = Router();

gamificationRouter.get('/', wrap(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  const [unlocked, streak, recent] = await Promise.all([
    prisma.userAchievement.findMany({ where: { userId: req.userId } }),
    getStreak(req.userId, user.timezone),
    prisma.xpEvent.findMany({ where: { userId: req.userId }, orderBy: { createdAt: 'desc' }, take: 10, include: { task: { select: { title: true } } } }),
  ]);
  const at = new Map(unlocked.map((u) => [u.key, u.unlockedAt]));
  res.json({
    ...levelProgress(user.xp),
    streak: streak.streak,
    activeToday: streak.activeToday,
    achievements: ACHIEVEMENTS.map(({ key, name, description }) => ({ key, name, description, unlockedAt: at.get(key) ?? null })),
    recentXp: recent.map((e) => ({ id: e.id, amount: e.amount, createdAt: e.createdAt, taskTitle: e.task?.title ?? null })),
  });
}));
