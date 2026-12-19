export interface Stats {
  completed: number;
  streak: number;
  focusMinutesTotal: number;
  criticalDone: number;
  accurateEstimates: number;
  level: number;
  dependencyChainsDone: number;
}

export interface AchievementDef {
  key: string;
  name: string;
  description: string;
  check: (s: Stats) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { key: 'first_task', name: 'First strike', description: 'Complete your first task.', check: (s) => s.completed >= 1 },
  { key: 'ten_tasks', name: 'Getting warm', description: 'Complete 10 tasks.', check: (s) => s.completed >= 10 },
  { key: 'fifty_tasks', name: 'Steady hands', description: 'Complete 50 tasks.', check: (s) => s.completed >= 50 },
  { key: 'hundred_tasks', name: 'Master smith', description: 'Complete 100 tasks.', check: (s) => s.completed >= 100 },
  { key: 'streak_3', name: 'Three in a row', description: 'Reach a 3-day streak.', check: (s) => s.streak >= 3 },
  { key: 'streak_7', name: 'Full week', description: 'Reach a 7-day streak.', check: (s) => s.streak >= 7 },
  { key: 'streak_30', name: 'Unbroken', description: 'Reach a 30-day streak.', check: (s) => s.streak >= 30 },
  { key: 'focus_1h', name: 'In the zone', description: 'Log 1 hour of focus time.', check: (s) => s.focusMinutesTotal >= 60 },
  { key: 'focus_10h', name: 'Deep worker', description: 'Log 10 hours of focus time.', check: (s) => s.focusMinutesTotal >= 600 },
  { key: 'critical', name: 'Under pressure', description: 'Complete a critical task.', check: (s) => s.criticalDone >= 1 },
  { key: 'estimator', name: 'Good judge', description: 'Finish 10 tasks with an estimate within 20% of reality.', check: (s) => s.accurateEstimates >= 10 },
  { key: 'chain', name: 'Link by link', description: 'Complete a task that depended on another task.', check: (s) => s.dependencyChainsDone >= 1 },
  { key: 'level_5', name: 'Level 5', description: 'Reach level 5.', check: (s) => s.level >= 5 },
];

export const unlockedKeys = (s: Stats) => ACHIEVEMENTS.filter((a) => a.check(s)).map((a) => a.key);
