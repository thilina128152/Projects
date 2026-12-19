export interface PlanTask {
  title: string;
  milestone?: string;
  date?: string | null;
  dependsOn?: number[];
}

export interface ProjectPlan {
  name: string;
  goal: string;
  tasks: PlanTask[];
}

export const importPrompt = 'Turn my project into JSON with name, goal, and tasks. Each task needs a title and can include milestone, date (YYYY-MM-DD), and dependsOn (an array of earlier task numbers, starting at 1). Put prerequisite tasks first.';

export function parseProjectPlan(source: string): ProjectPlan {
  const text = source.trim().replace(/^```(?:json|markdown|md)?\s*\n/i, '').replace(/\n```$/, '');
  if (text.startsWith('{')) {
    const plan: ProjectPlan = JSON.parse(text);
    if (typeof plan.name !== 'string' || typeof plan.goal !== 'string' || !Array.isArray(plan.tasks)
      || !plan.tasks.length || plan.tasks.some((task) => !task || typeof task.title !== 'string' || !task.title.trim()
        || (task.milestone !== undefined && typeof task.milestone !== 'string')
        || (task.date != null && typeof task.date !== 'string')
        || (task.dependsOn !== undefined && (!Array.isArray(task.dependsOn) || !task.dependsOn.every(Number.isInteger))))) {
      throw new Error('Use JSON with a name, goal, and a list of tasks with titles.');
    }
    return { name: plan.name, goal: plan.goal, tasks: plan.tasks.map(({ title, milestone, date, dependsOn }) => ({
      title, milestone, date, dependsOn,
    })) };
  }

  const plan: ProjectPlan = { name: '', goal: '', tasks: [] };
  let milestone: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    const named = /^(?:\*\*)?(Project|Goal)(?:\*\*)?:\s*(?:\*\*)?\s*(.+)$/i.exec(trimmed);
    const heading = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    const task = /^(?:[-*+]\s+|\d+[.)]\s+)(?:\[[ xX]\]\s+)?(.+)$/.exec(trimmed);
    if (named) {
      if (named[1].toLowerCase() === 'project') plan.name = named[2];
      else plan.goal = named[2];
    } else if (heading) {
      if (heading[1] === '#' && !plan.name) plan.name = heading[2];
      else milestone = heading[2];
    } else if (task) {
      plan.tasks.push({ title: task[1], milestone });
    }
  }
  if (!plan.tasks.length) throw new Error('Paste a bulleted or numbered task list, or use the JSON format.');
  return plan;
}
