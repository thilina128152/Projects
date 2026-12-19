import clsx from 'clsx';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { post } from '../lib/api';
import type { Energy } from '../lib/types';
import { useToast } from '../lib/toast';
import { errorMessage } from '../lib/hooks';

const OPTIONS: { value: Energy; label: string; hint: string }[] = [
  { value: 'LOW', label: 'Low', hint: 'Simple, admin tasks' },
  { value: 'MEDIUM', label: 'Medium', hint: 'Regular work' },
  { value: 'HIGH', label: 'High', hint: 'Deep, demanding work' },
];

export function EnergyPicker({ value }: { value: Energy | null }) {
  const qc = useQueryClient();
  const toast = useToast();
  const set = useMutation({
    mutationFn: (level: Energy) => post('/planner/energy', { level }),
    onSuccess: () => ['planner', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
    onError: (error) => toast({ kind: 'error', title: 'Could not update your energy', body: errorMessage(error) }),
  });
  return (
    <div role="radiogroup" aria-label="Current energy level" className="grid grid-cols-3 gap-2">
      {OPTIONS.map((o) => (
        <button
          key={o.value} role="radio" aria-checked={value === o.value} onClick={() => set.mutate(o.value)}
          className={clsx('rounded-lg border px-3 py-2 text-left transition-colors', value === o.value ? 'border-accent bg-accent/10' : 'border-line hover:bg-sunken')}
        >
          <span className="block text-sm font-semibold">{o.label}</span>
          <span className="block text-xs text-muted">{o.hint}</span>
        </button>
      ))}
    </div>
  );
}
