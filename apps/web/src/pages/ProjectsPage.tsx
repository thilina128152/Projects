import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, patch, post, ApiError } from '../lib/api';
import { importPrompt, parseProjectPlan, type ProjectPlan } from '../lib/projectImport';
import { displayDay } from '../lib/taskDates';

interface ProjectTask {
  id: string;
  title: string;
  milestone: string;
  date: string | null;
  done: boolean;
  waitingFor: string[];
}

interface Project {
  id: string;
  name: string;
  goal: string;
  tasks: ProjectTask[];
  nextTaskId: string | null;
}

export function ProjectsPage({ onBack }: { onBack: () => void }) {
  const client = useQueryClient();
  const projects = useQuery({ queryKey: ['projects'], queryFn: ({ signal }) => api<{ items: Project[] }>('/projects', { signal }) });
  const [source, setSource] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [preview, setPreview] = useState<ProjectPlan | null>(null);
  const [prerequisiteEdits, setPrerequisiteEdits] = useState<Record<number, string>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const items = projects.data?.items ?? [];
  const active = items.find((project) => project.id === activeId) ?? items[0];
  const importing = importOpen || !active;
  const editedTasks = preview?.tasks.map((task, index) => {
    const edit = prerequisiteEdits[index];
    if (edit === undefined) return task;
    const dependsOn = edit.trim() ? edit.split(',').map((value) => {
      const number = value.trim();
      return /^\d+$/.test(number) ? Number(number) : NaN;
    }) : [];
    return { ...task, dependsOn };
  });
  const invalidTasks = editedTasks?.map((task, index) =>
    !!task.dependsOn?.some((number) => !Number.isInteger(number) || number < 1 || number > index),
  );

  const issues = invalidTasks?.flatMap((invalid, index) => invalid ? [index] : []) ?? [];

  function prepareImport(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const plan = parseProjectPlan(source);
      const edits: Record<number, string> = {};
      plan.tasks.forEach((task, index) => {
        if (task.dependsOn?.some((number) => number < 1 || number > index)) {
          edits[index] = task.dependsOn.join(', ');
        }
      });
      setPrerequisiteEdits(edits);
      setPreview(plan);
    }
    catch (error) { setError(error instanceof SyntaxError ? 'The pasted JSON is incomplete or invalid.' : (error as Error).message); }
  }

  async function refresh() {
    await Promise.all([client.invalidateQueries({ queryKey: ['projects'] }), client.invalidateQueries({ queryKey: ['todos'] })]);
  }

  async function saveProject(event: FormEvent) {
    event.preventDefault();
    if (!preview || !editedTasks || invalidTasks?.includes(true) || busy) return;
    setBusy(true);
    setError('');
    try {
      const { id } = await post<{ id: string }>('/projects', { ...preview, tasks: editedTasks });
      setActiveId(id);
      setImportOpen(false);
      setPreview(null);
      setSource('');
      await refresh();
    } catch (error) {
      setError(error instanceof ApiError ? error.details?.[0]?.message ?? error.message : 'Could not save the project.');
    } finally { setBusy(false); }
  }

  async function toggle(task: ProjectTask) {
    setBusy(true);
    setError('');
    try {
      await patch(`/todos/${task.id}`, { done: !task.done });
      await refresh();
    } catch (error) {
      setError(error instanceof ApiError ? error.message : 'Could not update the task.');
    } finally { setBusy(false); }
  }

  return <main className="tasks-page projects-page">
    <button type="button" className="text-button projects-back" onClick={onBack}>
      <span aria-hidden="true">←</span> My tasks
    </button>
    <header className="page-header"><h1>Projects</h1></header>
    <div className="project-workspace">
      <nav className="project-panel project-library" aria-label="Project library">
        <button type="button" className="project-library-button" aria-current={importing ? 'page' : undefined}
          onClick={() => { setImportOpen(true); setError(''); }}>＋ Import a plan</button>
        <h2>Saved projects</h2>
        {projects.isPending && <p>Loading projects…</p>}
        {projects.isError && <button className="text-button" onClick={() => projects.refetch()}>Could not load projects. Try again.</button>}
        {projects.isSuccess && items.length === 0 && <p>No saved projects yet.</p>}
        {items.map((project) => <button type="button" className="project-library-button" key={project.id}
          aria-current={!importing && active?.id === project.id ? 'page' : undefined}
          onClick={() => { setActiveId(project.id); setImportOpen(false); setError(''); }}>{project.name}</button>)}
      </nav>

      {importing ? <aside className="project-panel project-sidebar" aria-labelledby="project-review-heading">
        <h2 id="project-review-heading">{preview ? 'Import review' : 'Plan format'}</h2>
        {preview ? <>
          <p>{preview.tasks.length} {preview.tasks.length === 1 ? 'task' : 'tasks'} in this plan</p>
          <p role="status" className={issues.length ? 'project-prerequisite-error' : undefined}>
            {issues.length ? `${issues.length} ${issues.length === 1 ? 'task needs' : 'tasks need'} prerequisite fixes` : 'Prerequisites ready'}
          </p>
          {issues.length > 0 && <ul className="project-issue-list" aria-label="Tasks with invalid prerequisites">
            {issues.map((index) => <li key={index}><a href={`#project-prerequisite-${index}`}>Task {index + 1}</a></li>)}
          </ul>}
          <button className="primary-button" form="project-preview" disabled={busy || issues.length > 0}>
            {busy ? 'Saving…' : 'Save project'}
          </button>
        </> : <>
          <p>Paste a bulleted list, or use structured JSON for dates and prerequisites.</p>
          <details><summary>Prompt for an AI model</summary><p>{importPrompt}</p></details>
        </>}
      </aside> : active && <ProjectOverview project={active} />}

      <div className="project-content">
        {error && <p className="error-message" role="alert">{error}</p>}
        {importing ? <section className="project-panel project-import" aria-label="Import a project plan">
          {!preview ? <>
            <h2>Import a project plan</h2>
            <form className="project-form" onSubmit={prepareImport}>
              <label>Paste a plan or a bulleted task list
                <textarea rows={9} maxLength={35000} value={source} onChange={(event) => setSource(event.target.value)} required />
              </label>
              <button className="primary-button" disabled={busy}>Preview plan</button>
            </form>
          </> : <>
            <div className="project-import-heading">
              <h2>Review your plan</h2>
              <button type="button" className="text-button" disabled={busy} onClick={() => { setPreview(null); setError(''); }}>Edit pasted plan</button>
            </div>
            <form id="project-preview" className="project-form project-preview" onSubmit={saveProject}>
              <label>Project name<input value={preview.name} maxLength={120} required onChange={(event) => setPreview({ ...preview, name: event.target.value })} /></label>
              <label>Goal<textarea rows={2} value={preview.goal} maxLength={2000} required onChange={(event) => setPreview({ ...preview, goal: event.target.value })} /></label>
              <ol>{preview.tasks.map((task, index) => <li key={index}>
                <span className="project-preview-title">{task.title}</span>
                {(task.milestone || task.date || (prerequisiteEdits[index] === undefined && !!task.dependsOn?.length)) &&
                  <small className="project-preview-meta">{[
                    task.milestone, task.date, prerequisiteEdits[index] === undefined && task.dependsOn?.length ? `After ${task.dependsOn.join(', ')}` : undefined,
                  ].filter(Boolean).join(' · ')}</small>}
                {prerequisiteEdits[index] !== undefined && <div className="project-prerequisite-edit">
                  <label htmlFor={`project-prerequisite-${index}`}>Prerequisites</label>
                  <input id={`project-prerequisite-${index}`} value={prerequisiteEdits[index]} aria-invalid={invalidTasks?.[index]}
                    aria-describedby={invalidTasks?.[index] ? `prerequisite-error-${index}` : undefined}
                    onChange={(event) => setPrerequisiteEdits({ ...prerequisiteEdits, [index]: event.target.value })} />
                  {invalidTasks?.[index] && <small id={`prerequisite-error-${index}`} className="project-prerequisite-error">
                    {index === 0 ? 'Clear this field for task 1.' : `Use task numbers 1–${index}, or leave blank.`}
                  </small>}
                </div>}
              </li>)}</ol>
              <button className="primary-button project-mobile-save" disabled={busy || issues.length > 0}>
                {busy ? 'Saving…' : 'Save project'}
              </button>
            </form>
          </>}
        </section> : active && <ProjectProgress project={active} busy={busy} onToggle={toggle} />}
      </div>
    </div>
  </main>;
}

function ProjectProgress({ project, busy, onToggle }: { project: Project; busy: boolean; onToggle: (task: ProjectTask) => void }) {
  const milestones = [...new Set(project.tasks.map((task) => task.milestone))];

  return <section className="project-panel project-progress">
    <h2>{project.name}</h2>
    <p className="project-goal">{project.goal}</p>
    {milestones.map((milestone) => {
      const tasks = project.tasks.filter((task) => task.milestone === milestone);
      return <section className="task-section" key={milestone}>
        <h3>{milestone} <small>{tasks.filter((task) => task.done).length}/{tasks.length}</small></h3>
        <ul className="task-list">{tasks.map((task) => <li className="task-row" key={task.id}>
          <label className="task-label">
            <input className="task-checkbox" type="checkbox" checked={task.done}
              disabled={busy || (!task.done && task.waitingFor.length > 0)} onChange={() => onToggle(task)} />
            <span className="task-details">
              <span className={task.done ? 'task-title completed' : 'task-title'}>{task.title}</span>
              {task.date && <time className="task-date" dateTime={task.date}>{displayDay(task.date)}</time>}
              {!task.done && task.waitingFor.length > 0 && <small>After {task.waitingFor.join(', ')}</small>}
            </span>
          </label>
        </li>)}</ul>
      </section>;
    })}
  </section>;
}

function ProjectOverview({ project }: { project: Project }) {
  const done = project.tasks.filter((task) => task.done).length;
  const next = project.tasks.find((task) => task.id === project.nextTaskId);

  return <aside className="project-panel project-sidebar" aria-labelledby="project-progress-heading">
    <h2 id="project-progress-heading">Progress</h2>
    <label>{done} of {project.tasks.length} tasks complete
      <progress value={done} max={project.tasks.length || 1} />
    </label>
    {next && <p className="project-next"><strong>Next step</strong>{next.title}</p>}
    {!next && project.tasks.length > 0 && <p className="project-next">
      {done === project.tasks.length ? 'Project complete.' : 'Remaining tasks are waiting on prerequisites.'}
    </p>}
  </aside>;
}
