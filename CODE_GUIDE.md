# How this app works

The app has two screens: sign in and your task list.

## Start reading here

| File | What it does |
| --- | --- |
| `apps/web/src/App.tsx` | Chooses the sign-in screen or task screen. |
| `apps/web/src/pages/SimpleTasksPage.tsx` | Displays the input, Add button, checkboxes, and delete buttons. |
| `apps/web/src/lib/useTodos.ts` | Loads tasks and handles add, check, and delete actions. |
| `apps/web/src/lib/taskDates.ts` | Groups current, upcoming, and completed tasks by date. |
| `apps/web/src/index.css` | Sets fonts, colours, spacing, and rounded corners. |
| `apps/api/src/routes/todos.ts` | Reads and saves tasks in the database. |

## What happens when you press Add?

1. The form calls `handleSubmit` in `SimpleTasksPage.tsx`.
2. It passes the title to `addTask` in `useTodos.ts`.
3. `addTask` sends a request to `POST /api/v1/todos`.
4. The API saves the title in PostgreSQL.
5. `refreshTasks` reloads the list so the new task appears.

Checking and deleting a task follow the same path through `toggleTask` and `deleteTask`.

## Common changes

- Change the accent colour: edit `--blue` and `--button-blue` in `index.css`.
- Change the font: edit `font-family` under `body` and `h1`.
- Change rounded corners: edit the `border-radius` values.
- Change page text: edit the words in `SimpleTasksPage.tsx` or `AuthPage.tsx`.

The `archive` folder contains the previous features. They are outside the active source and are not needed to understand or run the current app. The database schema retains earlier fields to preserve saved data.
