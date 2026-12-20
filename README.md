# Projects

Projects is a small app for managing daily tasks and tracking project plans. Use the desktop app offline or sign in to a hosted web workspace.

## Windows desktop app

Download the Windows x64 installer from [GitHub Releases](https://github.com/thilina128152/Projects/releases). The desktop app opens directly to a local workspace and saves tasks and projects on your device. Install it as a regular Windows user. The download bundles the runtime and database.

Select **Open online** and enter the HTTPS address of a hosted Projects site to open its sign-in page in your default browser. The desktop and online workspaces keep separate data.

To build the installer on Windows x64 with Node.js 22.12 or newer, run these commands from the project directory.

```powershell
npm.cmd ci
npm.cmd ci --prefix desktop
npm.cmd run package:win --prefix desktop
```

Find the installer in `desktop/dist`.

## Use the app

- **My tasks** shows today's work, upcoming tasks, and completed tasks. Use **Edit** to schedule a task or repeat it weekly. Tasks linked to a project display its name beside the task details.
- **Task history** has shortcuts for recent days. Open **Older history** to choose a month or a specific date. The month picker includes the last 12 months and earlier months with saved completions.
- **Projects** accepts a bulleted plan or structured JSON. Use the prompt in the import screen to get a plan with dates and prerequisites from an AI tool. Review the milestones and correct any flagged prerequisites before saving.
- Open a saved project to see its goal, overall completion percentage, and next available task. Check off tasks to update progress. A task becomes available once its prerequisites are complete.

Buttons and cards provide hover, press, and keyboard focus feedback. The background responds to the pointer and stays still when reduced motion is enabled.

## Run locally

Start Docker Desktop and configure `.env` from `.env.example` if needed. Run these commands from the project directory.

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

- `apps/web/src/pages/SimpleTasksPage.tsx` renders the task dashboard and history filters.
- `apps/web/src/pages/ProjectsPage.tsx` renders the import preview and saved project progress.
- `apps/web/src/lib/projectImport.ts` parses pasted plans before they are saved.
- `apps/web/src/index.css` holds the theme, layout, and control styles.

`AuthPage.tsx` is the sign-in form. `lib/auth.tsx` keeps track of the signed-in account, and `lib/api.ts` handles authenticated requests. `apps/api/src/routes/todos.ts` saves task changes to PostgreSQL.

The previous frontend screens are stored in `archive/advanced-ui` and are not part of the running app. The active frontend does not use Tailwind, charts, drag-and-drop, or a page router.

The retired API features and their tests are in `archive/advanced-api`. The running API provides account routes, `/api/v1/todos`, `/api/v1/projects`, and `/api/health`.

The font stack uses the device's system font: the native Apple font on iPhone and Mac, with system fallbacks on Windows and other devices. No font download is needed.
