export interface Edge {
  taskId: string;
  dependsOnId: string;
}

/** True if making `taskId` depend on `dependsOnId` would create a cycle. */
export function wouldCreateCycle(edges: Edge[], taskId: string, dependsOnId: string): boolean {
  if (taskId === dependsOnId) return true;
  const prereqs = new Map<string, string[]>();
  for (const e of edges) prereqs.set(e.taskId, [...(prereqs.get(e.taskId) ?? []), e.dependsOnId]);
  const seen = new Set<string>();
  const stack = [dependsOnId];
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === taskId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    stack.push(...(prereqs.get(cur) ?? []));
  }
  return false;
}

export const isBlocked = (prereqStatuses: string[]) => prereqStatuses.some((s) => s !== 'DONE');
