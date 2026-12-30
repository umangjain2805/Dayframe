# Dayframe

A calm, offline-first productivity dashboard that replaces the New Tab page in **Brave**, **Chrome** and **Microsoft Edge**.

Tasks · Pomodoro focus timer · Habit tracker · Today's agenda · Quick notes · Quick links · Weekly analytics · Web search · **Digital wellbeing (YouTube Shorts limiter)**

Everything is stored locally in your browser (`chrome.storage.local`). There is no backend, no account, no analytics or tracking, and no network requests unless you explicitly connect Google Calendar. The Shorts limiter runs entirely on your device too.

---

## Install in Brave (or any Chromium browser)

1. Build the extension (see below), or use the existing `dist/` folder.
2. Open `brave://extensions` (Chrome: `chrome://extensions`, Edge: `edge://extensions`).
3. Turn on **Developer mode** (toggle in the top-right).
4. Click **Load unpacked** and select the **`dist`** folder in this project.
5. Open a new tab. You'll see Dayframe.
   - Brave or Chrome may ask whether to keep the changed New Tab page. Choose **Keep it**.
   - In Brave, if a new tab still shows the Brave dashboard, open `brave://settings/newTab` and make sure *New tab page shows* is set to **Dashboard**. Extensions override that setting.

To update after rebuilding, click the **reload ↻** icon on the Dayframe card in `brave://extensions`. Your data is kept.

> Keep the `dist` folder where it is. Unpacked extensions load from disk, so moving or deleting the folder removes the extension. Removing the extension also deletes its data, so **export a backup first** (Settings → Your data).

## Build from source

Requirements: Node.js 18+ (tested with Node 22) and npm.

```bash
npm install
npm run build      # generates icons, type-checks, builds to dist/
```

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server at http://localhost:5173. Runs as a normal web page using `localStorage` and the Web Notifications API (no service worker). |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit |
| `npm run test:e2e` | Browser integration tests (Brave/Chromium; needs a built `dist/` and `openssl`) |
| `npm run check` | Lint + typecheck + unit tests + build + browser tests |

## Features

**Today's tasks:** add with Enter. The ⚙ sliders button sets priority, due date, time and repeat (daily or weekly). Click a task to edit or delete it. Drag rows to reorder, or focus a row and press **Alt+↑/↓**. Progress updates automatically. Times that have passed on unfinished tasks turn red. When unfinished tasks from earlier days exist, a banner asks whether to **carry them forward** or dismiss them.

**Pomodoro:** pick Focus, Short break or Long break from the header menu. Start, pause, resume and reset are available. ⚙ sets durations, the long-break interval, auto-start and notifications. The timer stores an absolute end time, and the service worker uses `chrome.alarms` to finish the session. It stays accurate across tab switches and closed tabs, and a desktop notification appears even when no Dayframe tab is open. Completed focus sessions feed the analytics.

**Weekly habit tracker:** tick days in the Mon–Sun grid. Use *This week ▾* to go back up to 3 weeks and fix missed check-ins. The 🔥 column shows the current streak. Click a habit name to rename it, change its icon, delete it, or view its history (16-week heatmap, current and longest streak, 30-day rate). Use **+** to add habits.

**Today's agenda:** a timeline of your events and timed tasks for today. The ongoing or next item is highlighted. Use **+** to add an event, and click one to edit or delete it. An *Upcoming* section lists events and task deadlines for the next 7 days.

**Quick notes:** click to edit and click away to see formatted text. Changes save automatically about 0.4 s after you stop typing. Supported formatting: `- bullets`, `- [ ] checklists` (tick them in preview), `1. numbered`, `# headings`, `**bold**`, `*italic*`, `` `code` ``, `~~strike~~` and links. Keyboard shortcuts are Ctrl+B and Ctrl+I. Lists continue on Enter. The *Notes ▾* menu switches, adds, renames and deletes notes.

**Quick links:** favicons come from the browser's own favicon cache (no network). Sites you haven't visited yet show a tidy monogram. Use **+** to add a link. Hover a tile and click ✎ to edit or remove it. Drag tiles, or press Alt+←/→, to reorder.

**Weekly productivity:** tasks completed per day (Mon–Sun) or focus minutes per day. These come from your real activity log, which survives task deletion. ⤢ opens detailed analytics: today and this week, focus time, sessions, habit completion rates, 8-week task trend, 14-day focus trend and per-habit rates.

**Search:** type a query to search, or a URL or domain (e.g. `github.com`, `localhost:3000`) to go there directly. Press `/` to focus the search bar. The engine (Google, DuckDuckGo, Bing, Brave Search, Ecosia, or a custom URL with `%s`) is set in Settings.

**Settings (gear icon):** name, dark/light/system theme, accent colour (presets or custom), background (plain, gradient presets, or your own photo with dimming), widget show/hide, **Arrange layout**, 12/24-hour clock, timer settings, **Digital wellbeing**, Google Calendar, **Export/Import JSON**, **Reset settings** and **Erase all data** (both ask for confirmation).

**Digital wellbeing:** a compact widget showing Shorts watched today, the remaining allowance, a progress bar, time spent on Shorts, this week's per-day chart and whether the limiter is on (🔒 = strict mode). The ⚙ button opens its settings. See [YouTube Shorts limiter](#youtube-shorts-limiter) below.

**Arrange layout:** drag any widget onto another widget or into an empty column. In arrange mode, each widget also has arrow buttons for keyboard users. The layout saves automatically.

**Cross-tab sync:** every open Dayframe tab updates live via `chrome.storage.onChanged`.

## YouTube Shorts limiter

Dayframe limits how many YouTube Shorts you watch per day (default **10**). It works in Brave, Chrome and Edge on `www.youtube.com` and `m.youtube.com`.

How it counts:
- Each Short is identified by its video id (`/shorts/<id>`). A Short counts after **3 seconds of active playback**: playing, in a visible tab, not paused. Quick swipes past a Short don't count.
- Each Short counts **once per day**. Refreshing, looping, replaying, going back to it or opening it in another tab doesn't count it again. Shorts you already watched today stay watchable.
- The first 10 Shorts play normally. The 11th, and every new Short after it, is blocked. The video is paused, autoplay is stopped, and scrolling and keyboard swipes are swallowed. A full-screen overlay shows your count, a progress bar, a countdown to midnight and two buttons: **Open Dayframe dashboard** and **Continue to regular YouTube**. There is no bypass button.
- All open YouTube tabs share one allowance and update instantly. Direct Shorts links are handled, as is YouTube's in-page (SPA) navigation and infinite scroll.
- Regular videos (`/watch`), the home page, search, channels and everything else on YouTube are never touched.
- The allowance resets at **local midnight**. Counts are stored per local calendar date, so nothing needs to run at midnight. An open overlay disappears on its own when the day rolls over.

**Settings → Digital wellbeing:**
- **Limit YouTube Shorts:** turn the limiter on or off. Shorts are still tracked while it's off, so your history stays complete.
- **Daily Shorts limit:** 1–200.
- **Strict mode:** changes that make the limit stricter (lowering it, turning the limiter on) apply immediately. Changes that relax it (raising the limit, turning the limiter off, leaving strict mode) are scheduled for the next day, and the pending change is shown. *Reset settings*, *Import JSON* and *Erase all data* follow the same rules, so they can't be used to skip the limit.
- **View Shorts history:** daily (last 14 days: count and time) and weekly (last 8 weeks: total and average per day). History is kept for 120 days.

How it works: a small content script (`content-youtube.js`, about 15 KB, no React) watches the URL and the active `<video>`, and only samples playback while a Short is on screen in a visible tab. It reports watched Shorts to the service worker. The service worker is the only writer of the `shorts` storage key, and it serializes every update through one queue. That means concurrent reports from several tabs can never double-count or overshoot the limit. Everything lives in `chrome.storage.local`, so browser restarts, closed tabs and page refreshes keep the allowance. Nothing leaves your device.

After updating from an earlier version, reload any YouTube tabs that were already open so the content script is injected into them.

## Google Calendar (optional)

Read-only display of today's events from your primary calendar. It needs a free OAuth Client ID from your own Google Cloud project. Dayframe has no shared backend, so it cannot ship one.

1. Load the extension first, then open **Settings → Google Calendar** and copy the **Authorized redirect URI**. It looks like `https://<extension-id>.chromiumapp.org/`.
2. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project and **enable the Google Calendar API**.
3. Configure the **OAuth consent screen**: External, add yourself as a *test user*, and add the scope `.../auth/calendar.readonly`.
4. Go to **Credentials → Create credentials → OAuth client ID**, choose type **Web application**, and add the redirect URI from step 1 under **Authorized redirect URIs**.
5. Paste the Client ID into Dayframe and click **Connect Google Calendar**. The browser asks for the optional `identity` permission, then shows Google's sign-in.

Notes:
- The extension ID of an unpacked extension depends on the folder path. If you move the folder, the redirect URI changes. Update it in Google Cloud.
- Access tokens are kept in `chrome.storage.session` (memory only) and refreshed silently when possible. Events are cached for 10 minutes.
- **Disconnect** revokes the token. Dayframe makes no Google requests while disconnected.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Save your data locally |
| `alarms` | Finish Pomodoro sessions reliably in the background |
| `notifications` | Tell you when a focus session or break ends |
| `favicon` | Show site icons from the browser's local favicon cache |
| `identity` *(optional)* | Requested only if you connect Google Calendar |
| Content script on `https://www.youtube.com/*`, `https://m.youtube.com/*` | The Shorts limiter. The browser shows this as *"Read and change your data on www.youtube.com and m.youtube.com"*. It reads only the page URL and video playback state, and talks only to Dayframe's own service worker. |

There are no other host permissions, no `tabs` permission and no remote code. The New Tab override uses `chrome_url_overrides`.

## Project structure

```
public/manifest.json          MV3 manifest (copied to dist/)
scripts/generate-icons.mjs    Dependency-free PNG icon generator
src/
  main.tsx, App.tsx           Bootstrap, theme, clock, day rollover
  types.ts                    Shared TypeScript interfaces
  content/                    YouTube content script (plain TS, built as one IIFE)
    youtube.ts                SPA navigation, enforcement, storage sync
    tracker.ts                Pure playback tracker (3 s rule, watch-time flushing)
    overlay.ts                Shadow-DOM blocking screen
  lib/                        Pure, tested business logic
    tasks.ts                  CRUD, ordering, recurrence, carry-forward, progress
    habits.ts                 Toggling, streaks, completion rates
    pomodoro.ts               Timestamp-based timer state machine
    analytics.ts              Daily/weekly series from the activity log
    wellbeing.ts              Shorts limit, counting, strict mode, history
    messages.ts               Content script <-> service worker messages
    search.ts                 URL detection, search engines, link validation
    markdown.ts               Safe markdown subset (AST, no innerHTML)
    layout.ts                 Widget layout model + move operations
    normalize.ts              Validation/coercion of stored & imported data
    importExport.ts           JSON backup format
    theme.ts, color.ts, date.ts, defaults.ts, env.ts, id.ts
  storage/
    adapter.ts                chrome.storage.local / localStorage adapters
    store.ts                  App store: per-key persistence, cross-tab sync, echo suppression
    ui.ts                     Ephemeral UI state (dialogs, arrange mode, toasts)
  services/
    pomodoroRunner.ts         Exactly-once phase completion (service worker + dev)
    shortsCoordinator.ts      Serialized, single-writer Shorts counting (service worker)
    googleCalendar.ts         OAuth via launchWebAuthFlow + Calendar API
  background/service-worker.ts  Alarms, notifications, completion, Shorts coordination
  components/                 Layout (header, greeting, dashboard grid) + UI primitives
  features/                   One folder per widget (tasks, pomodoro, habits, agenda, notes, links, analytics, wellbeing, settings)
tests/                        Vitest unit tests
scripts/e2e-shorts.mjs        Dependency-free browser integration test (DevTools protocol)
vite.content.config.ts        Separate IIFE build for the content script
```

## Testing

- **Unit tests** (`npm test`): 74 tests. The 21 Digital Wellbeing tests cover:
  - Shorts URL detection
  - allowing 10 Shorts and blocking the 11th
  - duplicate and replay handling
  - midnight reset
  - strict-mode rules, including protection against reset/import bypass
  - migration of existing settings and layouts
  - the service-worker coordinator under 70 concurrent multi-tab reports
  - persistence across worker and browser restarts
  - watch-time validation
  - the playback tracker: the 3 s rule, quick swipes, loops, refreshes and sleep gaps

  The original 53 tests cover tasks (ordering, recurrence idempotency, carry-forward, completion log), habits and streaks, date maths, the Pomodoro state machine, the exactly-once service-worker completion runner, search/URL detection, the markdown parser and editing helpers, layout moves, analytics series, colour contrast, data normalization, import/export validation and store cross-tab sync.
- **Browser integration** (`npm run test:e2e`): launches Brave (or Chromium) headless with `dist/` loaded. It maps `www.youtube.com` to a local HTTPS server that mimics YouTube's Shorts SPA: a playing video, `pushState` + `yt-navigate-finish` navigation and silent `replaceState` scrolling. It drives the browser over the DevTools protocol using Node's built-in WebSocket, with no npm dependencies. There are 15 scenarios:
  - a regular video is untouched
  - a direct link counts after 3 s, not before
  - quick swipes are ignored
  - refresh, replay and back-navigation don't double count
  - consecutive scrolling
  - two windows share one allowance
  - the 11th Short is blocked and paused, `play()` is undone and ArrowDown is swallowed
  - other tabs and new direct links are blocked
  - the overlay text has no bypass, and the *Continue* button works
  - the *Open dashboard* button works
  - regular videos still play after the limit
  - browser restart
  - midnight rollover unblocks open tabs
  - strict mode via the real settings UI, including *Reset settings*
  - the existing dashboard: all widgets render, a task can be added, no page errors

  A one-off check against live youtube.com confirmed real Shorts are counted, blocking applies after the limit (including a swallowed keyboard swipe), and `/watch` videos play normally.
- **End-to-end** (manual script, run in Brave with the built extension): New Tab override, adding a task, cross-tab sync of create and complete, analytics logging, notes autosave, URL navigation from search, and a Pomodoro session finishing through `chrome.alarms` with all Dayframe tabs closed (desktop notification and session recorded).

## Known limitations

- **Unpacked install.** Dayframe isn't published to a web store, so it's loaded with Developer Mode. Chromium may show a "developer mode extensions" reminder on startup.
- **Notification timing with no tab open.** Chrome limits `chrome.alarms` to a 30-second minimum delay. With a dashboard tab open, completion is exact to the second. With none open, it relies on the alarm, which is typically within a second or two of the end time. If the browser was closed when a session ended, the session is recorded on the next launch, but no stale notification is shown.
- **Favicons** come from the browser's cache, so a brand-new link shows a monogram until you've visited the site once.
- **Google Calendar** is read-only (today's events from the primary calendar), requires your own OAuth Client ID, and the redirect URI changes if the extension folder moves. Brave supports `launchWebAuthFlow`, but Brave Shields or a strict privacy setup can block Google sign-in pop-ups; allow it if needed.
- **Storage.** `chrome.storage.local` allows about 10 MB. Background photos are downscaled and compressed (≤ about 3.5 MB) to stay well inside it.
- **Sync between devices** is manual (Export/Import JSON). This keeps the extension fully offline.
- **Shorts limiter scope.** It's a self-control aid, not parental control. Removing the extension, switching browser or profile, or using a private window gets around it. You can close the private-window gap: `brave://extensions` → Dayframe → *Allow in Private*. Shorts previews that autoplay inside the home feed or search results aren't counted; only the Shorts player (`/shorts/…`) is. Watch time is measured only in visible tabs. Detection relies only on the `/shorts/<id>` URL and standard `<video>` elements, so YouTube redesigns are unlikely to break it.
- Completed tasks older than 60 days are pruned from the task list. Their completions remain in the analytics history.
