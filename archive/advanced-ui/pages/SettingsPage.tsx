import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { del, patch, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { errorMessage, useNamed } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { Icon } from '../components/Icon';

export function SettingsPage() {
  const { user, updateUser, logout } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    name: user!.name, timezone: user!.timezone, dailyCapacityMinutes: user!.dailyCapacityMinutes, focusMinutes: user!.focusMinutes,
    breakMinutes: user!.breakMinutes, longBreakMinutes: user!.longBreakMinutes,
  });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: k === 'name' || k === 'timezone' ? v : Number(v) }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { await updateUser(form); toast({ kind: 'success', title: 'Settings saved' }); } catch (err) { toast({ kind: 'error', title: errorMessage(err) }); }
  };

  return (
    <div className="max-w-3xl space-y-8">
      <h1 className="text-3xl font-bold">Settings</h1>

      <form onSubmit={save} className="card space-y-4 p-5">
        <h2 className="text-lg font-bold">Profile and planning</h2>
        <div><label className="label" htmlFor="s-name">Name</label><input id="s-name" className="field" value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={80} /></div>
        <div><label className="label" htmlFor="s-timezone">Timezone</label><input id="s-timezone" className="field" value={form.timezone} onChange={(e) => set('timezone', e.target.value)} placeholder="Asia/Kolkata" required /><p className="mt-1 text-xs text-muted">Dates, reminders, and daily totals use this timezone.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Num id="s-cap" label="Working time per day (minutes)" value={form.dailyCapacityMinutes} min={30} max={960} onChange={(v) => set('dailyCapacityMinutes', v)} />
          <Num id="s-focus" label="Focus session (minutes)" value={form.focusMinutes} min={1} max={180} onChange={(v) => set('focusMinutes', v)} />
          <Num id="s-break" label="Short break (minutes)" value={form.breakMinutes} min={1} max={60} onChange={(v) => set('breakMinutes', v)} />
          <Num id="s-long" label="Long break (minutes)" value={form.longBreakMinutes} min={1} max={120} onChange={(v) => set('longBreakMinutes', v)} />
        </div>
        <div>
          <label className="label" htmlFor="s-theme">Theme</label>
          <select id="s-theme" className="field !w-auto" value={user!.theme} onChange={(e) => updateUser({ theme: e.target.value as 'light' | 'dark' | 'system' }).catch((err) => toast({ kind: 'error', title: errorMessage(err) }))}>
            <option value="system">Match my device</option><option value="light">Light</option><option value="dark">Dark</option>
          </select>
        </div>
        <button className="btn-primary">Save changes</button>
      </form>

      <NamedManager kind="projects" title="Projects" />
      <NamedManager kind="categories" title="Categories" />
      <NamedManager kind="tags" title="Tags" />
      <button className="btn-outline" onClick={logout}>Sign out</button>
    </div>
  );
}

const Num = ({ id, label, value, min, max, onChange }: { id: string; label: string; value: number; min: number; max: number; onChange: (v: string) => void }) => (
  <div><label className="label" htmlFor={id}>{label}</label><input id={id} className="field" type="number" min={min} max={max} value={value} onChange={(e) => onChange(e.target.value)} required /></div>
);

function NamedManager({ kind, title }: { kind: 'projects' | 'categories' | 'tags'; title: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data = [] } = useNamed(kind);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#1F8A83');
  const refresh = () => { ['tasks', 'planner', 'dashboard', 'analytics', kind].forEach((key) => qc.invalidateQueries({ queryKey: [key] })); };
  const add = useMutation({ mutationFn: () => post(`/${kind}`, { name, color }), onSuccess: () => { setName(''); refresh(); }, onError: (e) => toast({ kind: 'error', title: errorMessage(e) }) });
  const remove = useMutation({ mutationFn: (id: string) => del(`/${kind}/${id}`), onSuccess: refresh, onError: (e) => toast({ kind: 'error', title: errorMessage(e) }) });
  const rename = useMutation({ mutationFn: (v: { id: string; name: string }) => patch(`/${kind}/${v.id}`, { name: v.name }), onSuccess: refresh, onError: (e) => toast({ kind: 'error', title: errorMessage(e) }) });

  return (
    <section className="card p-5">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      <ul className="mb-4 space-y-1.5">
        {data.length === 0 && <li className="text-sm text-muted">None yet.</li>}
        {data.map((i) => (
          <li key={i.id} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: i.color }} />
            <input className="field !py-1" defaultValue={i.name} aria-label={`Rename ${i.name}`} maxLength={40} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== i.name) rename.mutate({ id: i.id, name: v }); else e.target.value = i.name; }} />
            <button className="btn-ghost !p-1.5" aria-label={`Delete ${i.name}`} onClick={() => remove.mutate(i.id)}><Icon name="trash" className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
        <input aria-label={`New ${title.toLowerCase()} colour`} type="color" className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-line bg-panel p-1" value={color} onChange={(e) => setColor(e.target.value)} />
        <input className="field" placeholder={`New ${title.toLowerCase().replace(/s$/, '').replace('categorie', 'category')}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        <button className="btn-outline shrink-0">Add</button>
      </form>
    </section>
  );
}
