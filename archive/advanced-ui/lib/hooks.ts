import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post } from './api';
import type { CompleteResult, Named, Task } from './types';
import { useToast } from './toast';
import { ApiError } from './api';

export const useTasks = (params: Record<string, string> = {}) => {
  const qs = new URLSearchParams(params).toString();
  return useQuery({ queryKey: ['tasks', params], queryFn: () => get<{ items: Task[] }>(`/tasks${qs ? `?${qs}` : ''}`).then((r) => r.items) });
};

export const useNamed = (kind: 'projects' | 'categories' | 'tags') =>
  useQuery({ queryKey: [kind], queryFn: () => get<{ items: Named[] }>(`/${kind}`).then((r) => r.items) });

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || e.message : e instanceof Error ? e.message : 'Something went wrong. Try again.');

/** Invalidate everything that derives from tasks. */
export function useRefreshAll() {
  const qc = useQueryClient();
  return () => Promise.all(['tasks', 'dashboard', 'planner', 'analytics', 'gamification', 'focus', 'missions'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useCompleteTask() {
  const toast = useToast();
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (v: { id: string; actualMinutes?: number }) => post<CompleteResult>(`/tasks/${v.id}/complete`, v.actualMinutes != null ? { actualMinutes: v.actualMinutes } : {}),
    onSuccess: (r) => {
      toast({ kind: 'success', title: r.xpAwarded > 0 ? `+${r.xpAwarded} XP` : 'Task complete', body: r.leveledUp ? `Level up! You are now level ${r.level}.` : r.xpAwarded === 0 ? r.xpReasons[0] : undefined });
      r.newAchievements.forEach((a) => toast({ kind: 'success', title: `Achievement: ${a.name}`, body: a.description }));
      refresh();
    },
    onError: (e) => toast({ kind: 'error', title: "Couldn't complete the task", body: errorMessage(e) }),
  });
}

export function useReopenTask() {
  const refresh = useRefreshAll();
  const toast = useToast();
  return useMutation({ mutationFn: (id: string) => post(`/tasks/${id}/reopen`), onSuccess: refresh, onError: (e) => toast({ kind: 'error', title: "Couldn't reopen", body: errorMessage(e) }) });
}

export function useDeleteTask() {
  const refresh = useRefreshAll();
  const toast = useToast();
  return useMutation({ mutationFn: (id: string) => del(`/tasks/${id}`), onSuccess: () => { toast({ title: 'Task deleted' }); refresh(); }, onError: (e) => toast({ kind: 'error', title: "Couldn't delete", body: errorMessage(e) }) });
}
