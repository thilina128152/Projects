# Projects

Projects is a small app for managing daily tasks and tracking project plans. Sign in to keep your work private and saved between visits.

Open **Projects** from the task list to import a bulleted plan or structured JSON, review tasks and prerequisites, and save the plan. The project workspace shows milestones, completion progress, and the next task you can start.

New tasks appear under **Today**. Use **Edit** to schedule a task for a future date and move it to **Upcoming**. Checked tasks move to **Completed**, grouped by the day you finished them.

Use the recent-day shortcuts or **Older history** to find past completions. If you delete a task by accident, select **Undo** within ten seconds.

## Run locally

Start Docker Desktop, install dependencies, and configure `.env` from `.env.example` if needed. From this directory:

```powershell
npm.cmd install
npm.cmd run start:local
```

Open http://localhost:8080. The launcher starts PostgreSQL on port 5433, synchronizes the schema, builds the app, and starts the API and web server. Keep the terminal open; Ctrl+C stops the app and preserves the database.

Set `DB_PORT` or `WEB_PORT` in `.env` if those ports are in use. Choose your own database password and a JWT secret of at least 32 characters. Keep `.env` out of version control.

## Run with Docker

```powershell
docker compose up --build --detach --wait
```

The application opens on the same URL. See [DEPLOYMENT.md](DEPLOYMENT.md) for health checks, CI, and backup instructions.

## Check the code

```powershell
npm.cmd test
npm.cmd run build
```

Database integration tests run when `TEST_DATABASE_URL` points to a separate database named `taskforge_test` with the Prisma schema applied. CI sets this up automatically. Never use your application database for regression tests.

The list uses `/api/v1/todos` with a title, an optional planned date, and a done flag. Checking a task records when it was finished. Existing task and account data is preserved.

## Read the code

See [CODE_GUIDE.md](CODE_GUIDE.md) for a short walkthrough of what happens when you press Add and where to change the design.

Start with these three files:

1. `apps/web/src/pages/SimpleTasksPage.tsx` displays the task list and buttons.
2. `apps/web/src/lib/useTodos.ts` loads, adds, checks, and deletes tasks.
3. `apps/web/src/index.css` controls the fonts, colours, spacing, and rounded corners using ordinary CSS.

`AuthPage.tsx` is the sign-in form. `lib/auth.tsx` keeps track of the signed-in account, and `lib/api.ts` handles authenticated requests. `apps/api/src/routes/todos.ts` saves task changes to PostgreSQL.

The previous frontend screens are stored in `archive/advanced-ui` and are not part of the running app. The active frontend does not use Tailwind, charts, drag-and-drop, or a page router.

The retired API features and their tests are in `archive/advanced-api`. The running API provides account routes, `/api/v1/todos`, `/api/v1/projects`, and `/api/health`.

The font stack uses the device's system font: the native Apple font on iPhone and Mac, with system fallbacks on Windows and other devices. No font download is needed.
