# Projects - Todo app that prioritizes projects

A single-page, no-backend to-do app: today's tasks, a progress ring, priorities,
search, an offline "Ask about your day" analysis panel, an AI-tool-usage log, and
full task history — all persisted in the browser via `localStorage`. No account,
no server, no API keys required.

## Files

```
index.html    — markup, links to the two files below
styles.css    — all styling (light/dark theme via CSS variables)
app.js        — all app logic (vanilla JS, no build step, no dependencies)
```

Everything runs from static files. There is no build process — you can open
`index.html` directly in a browser, or deploy the three files as-is to any
static host.

## Run it locally

Just double-click `index.html`, or serve it so `fetch`/storage behave exactly
like they will in production:

```bash
# any of these work — pick whichever you have installed
python3 -m http.server 8000
npx serve .
npx http-server .
```

Then visit `http://localhost:8000`.

## Deploy it

Since it's just static files, any static host works. A few easy options:

**Netlify (drag and drop)**
1. Go to https://app.netlify.com/drop
2. Drag the folder containing `index.html`, `styles.css`, `app.js` onto the page
3. Done — you get a live URL immediately

**Vercel**
```bash
npm i -g vercel
vercel --prod
```
(run from inside this folder)

**GitHub Pages**
1. Push these three files to a GitHub repo
2. Repo Settings → Pages → set source to your main branch, root folder
3. Your app is live at `https://<username>.github.io/<repo>/`

**Cloudflare Pages**
1. Push to a GitHub repo
2. Cloudflare dashboard → Pages → Connect to Git → pick the repo
3. Leave build command empty, output directory as `/`

## Data & storage notes

- All tasks and AI-tool logs are stored in the visitor's own browser via
  `localStorage`, scoped to whatever domain you deploy this on. Nobody's data
  is sent to a server — including yours once deployed.
- Because storage is per-browser and per-domain, a visitor's tasks won't
  follow them across devices or browsers. The in-app **Export backup /
  Import backup** buttons (in the History panel) let anyone download and
  restore their own data as a `.json` file.
- Local file (`file://`) use and hosted (`https://`) use both work identically
  — nothing here depends on a live network connection.

## Customizing

- Colors and theme tokens are CSS variables at the top of `styles.css`
  (`:root` for light mode, `[data-theme="dark"]` for dark mode).
- The "Ask about your day" logic (a local, rule-based analysis engine — not
  a live AI call) lives in `app.js` inside the `analyzeQuery()` function, if
  you want to add more question patterns.
