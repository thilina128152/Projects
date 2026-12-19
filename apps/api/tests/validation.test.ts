import { describe, expect, it } from 'vitest';
import { newTodo, todoUpdate } from '../src/lib/todoValidation.js';

describe('Simple task input', () => {
  it('trims a task title before saving', () => {
    expect(newTodo.parse({ title: '  Buy milk  ' })).toEqual({ title: 'Buy milk' });
  });

  it('rejects blank and oversized titles', () => {
    expect(newTodo.safeParse({ title: '   ' }).success).toBe(false);
    expect(newTodo.safeParse({ title: 'x'.repeat(201) }).success).toBe(false);
  });

  it('does not accept hidden advanced options', () => {
    expect(newTodo.safeParse({ title: 'Read a book', priority: 'HIGH' }).success).toBe(false);
  });

  it('requires a real boolean for the checkbox', () => {
    expect(todoUpdate.parse({ done: false })).toEqual({ done: false });
    expect(todoUpdate.safeParse({ done: 'false' }).success).toBe(false);
  });

  it('accepts real calendar dates and rejects invalid ones', () => {
    expect(newTodo.parse({ title: 'Tomorrow', date: '2028-02-29' }).date).toBe('2028-02-29');
    expect(newTodo.safeParse({ title: 'Task', date: '2027-02-29' }).success).toBe(false);
    expect(newTodo.safeParse({ title: 'Task', date: '2026-04-31' }).success).toBe(false);
    expect(newTodo.safeParse({ title: 'Task', date: '12/20/2026' }).success).toBe(false);
  });
});
