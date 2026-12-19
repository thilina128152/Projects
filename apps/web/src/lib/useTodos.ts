import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, post, patch, del, ApiError } from './api';

export interface Todo {
  id: string;
  title: string;
  done: boolean;
  date: string | null;
  completedAt: string | null;
  weekly: boolean;
  projectName?: string;
}

// This file handles data. The page only handles what you see.
export function useTodos() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [undo, setUndo] = useState<{ id: string; deletedAt: string } | null>(null);
  const dismissUndo = useCallback(() => setUndo(null), []);

  const query = useQuery({
    queryKey: ['todos'],
    queryFn: async ({ signal }) => {
      const result = await api<{ items: Todo[] }>('/todos', { signal });
      return result.items;
    },
  });

  async function refreshTasks() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['todos'] }),
      queryClient.invalidateQueries({ queryKey: ['projects'] }),
    ]);
  }

  async function addTask(title: string) {
    setBusy(true);
    setError('');
    try {
      await post('/todos', { title });
      await refreshTasks();
      return true;
    } catch {
      setError('Could not add the task. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function toggleTask(task: Todo) {
    setBusy(true);
    setError('');
    try {
      await patch(`/todos/${task.id}`, { done: !task.done });
      await refreshTasks();
    } catch (error) {
      setError(error instanceof ApiError ? error.message : 'Could not update the task. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function editTask(id: string, changes: { title?: string; date?: string | null; weekly?: boolean }) {
    setBusy(true);
    setError('');
    try {
      await patch(`/todos/${id}`, changes);
      await refreshTasks();
      return true;
    } catch {
      setError('Could not save the changes. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function deleteTask(id: string) {
    setBusy(true);
    setError('');
    try {
      const { deletedAt } = await del<{ deletedAt: string }>(`/todos/${id}?undo=true`);
      setUndo({ id, deletedAt });
      await refreshTasks();
    } catch {
      setError('Could not delete the task. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function undoDelete() {
    if (!undo) return;
    setBusy(true);
    setError('');
    try {
      await post(`/todos/${undo.id}/restore`, { deletedAt: undo.deletedAt });
      setUndo(null);
      await refreshTasks();
    } catch {
      setError('Could not restore the task. The undo period may have expired.');
    } finally {
      setBusy(false);
    }
  }

  return {
    tasks: query.data ?? [],
    loading: query.isPending,
    loadFailed: query.isError,
    busy,
    error,
    addTask,
    toggleTask,
    editTask,
    deleteTask,
    undo,
    undoDelete,
    dismissUndo,
    reload: query.refetch,
  };
}
