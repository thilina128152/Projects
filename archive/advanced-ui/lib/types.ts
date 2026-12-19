export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type Status = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type Energy = 'LOW' | 'MEDIUM' | 'HIGH';
export type Recurrence = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface User {
  id: string; email: string; name: string; theme: 'light' | 'dark' | 'system'; timezone: string; xp: number;
  dailyCapacityMinutes: number; focusMinutes: number; breakMinutes: number; longBreakMinutes: number;
}
export interface Named { id: string; name: string; color: string }
export interface TaskRef { id: string; title: string; status: Status }
export interface ChecklistItem { id: string; text: string; done: boolean }

export interface Task {
  id: string; title: string; description: string; priority: Priority; status: Status; energy: Energy;
  dueDate: string | null; reminderAt: string | null; recurrence: Recurrence; recurrenceEvery: number;
  estimateMinutes: number | null; actualMinutes: number | null; postponeCount: number; position: number;
  plannedFor: string | null; excludedFor: string | null; parentId: string | null; completedAt: string | null; createdAt: string;
  tags: Named[]; project: Named | null; category: Named | null; projectId: string | null; categoryId: string | null;
  checklistItems: ChecklistItem[]; subtasks: TaskRef[]; prerequisites: TaskRef[]; dependents: TaskRef[]; blocked: boolean;
  missionStep?: { missionId: string; evidence: string } | null;
}

export interface MissionTemplate {
  key: string; title: string; subtitle: string; difficulty: string; outcome: string; tools: string[];
  steps: { title: string; minutes: number }[];
}
export interface MissionStep {
  id: string; missionId: string; position: number; objective: string; verification: string; rollback: string; evidence: string; task: Task;
}
export interface Mission {
  id: string; templateKey: string; title: string; projectId: string; completed: number; total: number; progress: number;
  status: 'active' | 'complete'; nextStepId: string | null; steps: MissionStep[];
}

export interface PlanItem { taskId: string; minutes: number; score: number; pinned: boolean; reasons: string[]; task: Task }
export interface PlanResponse {
  todayKey: string; energy: Energy | null;
  plan: {
    scheduled: PlanItem[]; deferred: PlanItem[]; blocked: Task[]; excluded: Task[];
    totalMinutes: number; capacityMinutes: number; remainingMinutes: number; overbooked: boolean;
    dailyCapacityMinutes: number; usedMinutes: number;
  };
}

export interface CompleteResult {
  task: Task; xpAwarded: number; xpReasons: string[]; leveledUp: boolean; level: number;
  newAchievements: { key: string; name: string; description: string }[];
}

export interface LevelInfo { level: number; xp: number; levelStartXp: number; nextLevelXp: number; progress: number }

export interface Dashboard {
  name: string; today: string;
  progress: { done: number; total: number; remaining: number };
  tasksRemaining: number; overdue: Task[]; overdueCount: number; upcoming: Task[];
  score: number; focusMinutes: number; streak: number; activeToday: boolean; level: LevelInfo; energy: Energy | null;
  recommendations: PlanItem[]; plan: { totalMinutes: number; capacityMinutes: number; overbooked: boolean };
}

export interface Analytics {
  range: 'day' | 'week' | 'month';
  series: { day: string; completed: number; created: number; focusMinutes: number; score: number }[];
  totals: { completed: number; focusMinutes: number; completionRate: number | null; averageScore: number };
  overdue: { now: number; completedLate: number; completedOnTime: number; oldest: { id: string; title: string; dueDate: string }[] };
  productiveDays: { weekday: number; count: number; best: boolean }[];
  estimation: { count: number; accuracyPercent: number | null; avgRatio: number | null; bias: 'underestimate' | 'overestimate' | 'accurate' | null };
  procrastination: {
    flagged: { taskId: string; title: string; postponeCount: number; severity: 'watch' | 'high'; suggestion: string }[];
    postponesByWeekday: number[]; mostPostponedWeekday: number | null;
    unfinishedByPriority: Record<string, number>; unfinishedByCategory: { name: string; count: number }[]; insights: string[];
  };
}

export interface Gamification extends LevelInfo {
  streak: number; activeToday: boolean;
  achievements: { key: string; name: string; description: string; unlockedAt: string | null }[];
  recentXp: { id: string; amount: number; createdAt: string; taskTitle: string | null }[];
}

export interface FocusToday {
  sessions: { id: string; startedAt: string; focusedSeconds: number; completedCycle: boolean; task: { id: string; title: string } | null }[];
  focusedSeconds: number;
  completedToday: { id: string; title: string; completedAt: string }[];
}
