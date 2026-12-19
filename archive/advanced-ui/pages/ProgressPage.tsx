import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { get } from '../lib/api';
import type { Gamification } from '../lib/types';
import { Icon } from '../components/Icon';
import { QueryError } from '../components/QueryError';

export function ProgressPage() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['gamification'], queryFn: () => get<Gamification>('/gamification') });
  if (isError) return <QueryError retry={refetch} message="Could not load your progress." />;
  if (isLoading || !data) return <p className="text-muted">Loading…</p>;
  const unlocked = data.achievements.filter((a) => a.unlockedAt).length;

  return (
    <div className="space-y-6">
      <header><h1 className="text-3xl font-bold">Progress</h1><p className="mt-1 text-muted">XP comes from finishing work, never from creating it. Harder and longer tasks pay more.</p></header>

      <section className="card p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-sm text-muted">Level</p><p className="font-display text-6xl font-bold leading-none">{data.level}</p></div>
          <div className="flex items-center gap-2 text-brass"><Icon name="flame" className="h-6 w-6" /><span className="font-display text-3xl font-bold">{data.streak}</span><span className="text-sm text-muted">day streak{data.streak > 0 && !data.activeToday ? ' (complete a task today to keep it)' : ''}</span></div>
        </div>
        <div className="mt-5 h-4 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={Math.round(data.progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className="forge-bar h-full rounded-full" style={{ width: `${data.progress * 100}%` }} /></div>
        <p className="mt-2 text-sm text-muted">{data.xp - data.levelStartXp} / {data.nextLevelXp - data.levelStartXp} XP to level {data.level + 1}</p>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">Achievements <span className="font-normal text-muted">{unlocked} of {data.achievements.length}</span></h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.achievements.map((a) => (
            <li key={a.key} className={clsx('card flex gap-3 p-4', !a.unlockedAt && 'opacity-55')}>
              <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', a.unlockedAt ? 'bg-brass/20 text-brass' : 'bg-sunken text-muted')}><Icon name={a.unlockedAt ? 'trophy' : 'lock'} /></span>
              <div><p className="font-semibold">{a.name}</p><p className="text-sm text-muted">{a.description}</p>{a.unlockedAt && <p className="mt-1 text-xs text-muted">Unlocked {new Date(a.unlockedAt).toLocaleDateString()}</p>}</div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="mb-2 text-lg font-bold">Recent XP</h2>
        {data.recentXp.length === 0 ? <p className="text-sm text-muted">Complete a task to earn your first XP.</p> : (
          <ul className="divide-y divide-line/60 text-sm">{data.recentXp.map((e) => <li key={e.id} className="flex justify-between py-2"><span>{e.taskTitle ?? 'Task'}</span><span className="font-semibold text-brass">+{e.amount} XP</span></li>)}</ul>
        )}
      </section>
    </div>
  );
}
