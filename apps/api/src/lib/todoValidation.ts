import { z } from 'zod';

// Store calendar dates separately from the time a task was completed.
export const taskDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Enter a valid date');

const title = z.string().trim().min(1, 'Enter a task').max(200);

export const newTodo = z.object({
  title,
  date: taskDate.optional(),
}).strict();

export const todoUpdate = z.object({
  done: z.boolean().optional(),
  title: title.optional(),
  date: taskDate.nullable().optional(),
  weekly: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Enter a change');
