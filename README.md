# Dayframe V2

A calm, privacy-first **personal productivity OS** that replaces the New Tab page in **Brave**, **Chrome** and **Microsoft Edge**.

**On the New Tab:** tasks · Pomodoro + **Deep Work** · habits · today's agenda · notes · links · weekly productivity · digital wellbeing, plus optional widgets (activity heatmap, streaks, Task-to-Unlock, screen time, DSA today, internships), a customizable grid layout and **Zen mode**.

**On dedicated pages** (`app.html`): Deep Work, Task-to-Unlock, Screen time & site limits, Shorts & Reels limits, DSA tracker, Learning roadmaps, Projects, Internship tracker, Analytics, Achievements.

Everything is stored locally in your browser (`chrome.storage.local`). There is no backend, no account, no analytics or tracking, and no network requests unless you explicitly connect Google Calendar.

> Upgrading from Dayframe 1.x? Your data is migrated automatically (and a backup of the old data is kept). See [docs/ARCHITECTURE.md → Storage & migrations](docs/ARCHITECTURE.md#storage--migrations).

---

## Install in Brave (or any Chromium browser)

1. Build the extension (see below), or use the existing `dist/` folder.
2. Open `brave://extensions` (Chrome: `chrome://extensions`, Edge: `edge://extensions`).
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the **`dist`** folder in this project.
5. Open a new tab. You'll see Dayframe.
   - Brave or Chrome may ask whether to keep the changed New Tab page. Choose **Keep it**.
   - In Brave, if a new tab still shows the Brave dashboard, open `brave://settings/newTab` and make sure *New tab page shows* is set to **Dashboard**.
6. *(Recommended)* Open **Settings → Site access** and click **Allow** for *All websites*. This enables screen time, the personal blocking page and closing distracting tabs that are already open. Without it, restrictions still apply using the browser's plain "blocked" page. See [Permissions](#permissions).

**Updating from 1.x:** rebuild (or replace `dist/`), then click **reload ↻** on the Dayframe card in `brave://extensions`. Your data is kept and migrated. Reload any YouTube tabs that were already open. Because V2 adds the *declarativeNetRequest* permission, the browser may show a new permission notice.

> Keep the `dist` folder where it is: unpacked extensions load from disk. Removing the extension deletes its data, so **export a backup first** (Settings → Your data).

## Build from source

Requirements: Node.js 18+ (tested with Node 22) and npm.

```bash
npm install
npm run build      # icons, type-check, builds dist/ (pages, service worker, 2 content scripts)
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server at http://localhost:5173 (runs as a web page with `localStorage`; no service worker, so blocking/tracking are inactive) |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit |
| `npm run test:e2e` | Browser tests in Brave/Chromium (needs a built `dist/` and `openssl`) |
| `npm run check` | Lint + typecheck + unit tests + build + browser tests |

## What's in V2 (short tour)

Full details: **[docs/FEATURES.md](docs/FEATURES.md)**.

| Area | Highlights |
| --- | --- |
| **Deep Work** | 25/50/90/custom sessions on the shared Pomodoro timer; distracting sites blocked across all tabs and windows; allowlist; scheduled sessions (start even with no tab open); strict mode (no pause, no early end, no bypass); optional blocking during every Pomodoro focus; history and focus streak. |
| **Task-to-Unlock** | Mark tasks (or recurring tasks) as mandatory; entertainment sites stay locked until they're done (plus optional minimum task count / focus minutes). Tick tasks right on the blocking page to unlock. Strict mode defers loosening to tomorrow and locks today's mandatory tasks. |
| **Screen time** | Browser-only, privacy-first: active tab of the focused window, idle- and lock-aware. Daily / weekly / 30-day views, productive vs distracting vs neutral (customizable), most-used sites, daily site limits with a 5-minute warning. |
| **Shorts & Reels** | YouTube Shorts (default 10/day) and Instagram Reels limiters: counted per video id after 3 s of playback, no double counting, SPA/infinite scroll aware, optional daily watch-time limits, strict mode, history. |
| **Developer** | DSA tracker (difficulty, topics, platform, status, links, notes, spaced revisions, goals, streak), learning roadmaps (subjects, topics, milestones, resources), projects (milestones, tasks, deadlines, GitHub link). "Add to today" links items to your task list; completing the task completes the item. |
| **Internships** | Kanban + table, search/sort/filter, interviews, follow-ups, deadlines, notifications, weekly goal, funnel and response-rate analytics; interviews & deadlines appear in Today's agenda. |
| **Dashboard** | Drag-and-drop grid with resize handles, minimum sizes, collision-free placement, show/hide, restore default, keyboard editing, responsive stacking on narrow screens. |
| **Heatmap & streaks** | GitHub-style year/13-week/week views from real recorded activity, configurable categories, task/coding/habit/deep-work streaks, records, achievements with a single subtle celebration. |
| **Zen mode** | `Z` to enter, `Esc`/`Z` to leave: big timer, current priority, clock, optional full screen. |
| **Themes** | Dark, light, AMOLED, system, custom; accent colors; wallpaper with blur/brightness/dim; widget transparency; reduced-motion setting. |
| **Analytics** | One page combining tasks, focus, screen time, Shorts/Reels, DSA, applications and habits with 7/30/90/custom ranges, previous-period comparison and a data table. |

## Permissions

| Permission | Why | Shown to you as |
| --- | --- | --- |
| `storage` | Save your data locally | — |
| `alarms` | Finish timers, start scheduled sessions, midnight resets, reminders | — |
| `notifications` | Session ends, scheduled starts, limit warnings, interview/follow-up reminders | Display notifications |
| `favicon` | Site icons from the browser's local cache | — |
| `declarativeNetRequest` | Block distracting sites during focus, Task-to-Unlock and after site limits (enforced by the browser across every tab) | *Block content on any page* |
| `idle` | Don't count screen time while you're away or the screen is locked | — |
| `scripting` | Register the Reels script after you allow Instagram; show the "5 minutes left" banner | — |
| Content script on `www.youtube.com`, `m.youtube.com` | The Shorts limiter (unchanged from 1.x) | Read and change your data on youtube.com |
| **Optional:** all websites (`https://*/*`, `http://*/*`) | Requested only when you click *Allow site access*: screen time (needs the active tab's URL), the personal blocking page (DNR redirects require host access), closing already-open distracting tabs, limit banners | Read and change all your data on all websites |
| **Optional:** `www.instagram.com` | Requested when you enable the Reels limiter | Read and change your data on instagram.com |
| **Optional:** `identity` | Only if you connect Google Calendar | — |

No `tabs` or `history` permission, no remote code, no external requests. With optional access revoked, every restriction still works through plain network blocking; only screen time, the personal blocking page and the Reels limiter need access. Details: [docs/ARCHITECTURE.md → Permissions](docs/ARCHITECTURE.md#permissions).

## Honest limitations

Read the full list in [docs/FEATURES.md → Known limitations](docs/FEATURES.md#known-limitations). The most important:

- **Restrictions can be bypassed** by disabling or removing the extension, using another browser/profile, or (unless you allow Dayframe there) a private window. Strict mode makes bypassing a deliberate act, not an impulse. It is a self-control aid, not parental control.
- **Screen time measures this browser only**, never system-wide screen time.
- Without site access, sites are blocked with the browser's generic page, and tabs that were already open on a blocked site stay as they are until reloaded or navigated.
- Shorts/Reels previews embedded in feeds (no `/shorts/` or `/reel/` URL) aren't counted.

## Documentation

- [docs/FEATURES.md](docs/FEATURES.md) — every feature, how it behaves, edge cases, known limitations
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — modules, service worker, enforcement, storage schema & migrations, permissions, performance
- [docs/TESTING.md](docs/TESTING.md) — test suites and the latest results
- [CHANGELOG.md](CHANGELOG.md)

## Google Calendar (optional)

Read-only display of today's events from your primary calendar. It needs a free OAuth Client ID from your own Google Cloud project (Dayframe has no shared backend).

1. Load the extension, open **Settings → Google Calendar** and copy the **Authorized redirect URI** (`https://<extension-id>.chromiumapp.org/`).
2. In [Google Cloud Console](https://console.cloud.google.com/), create or select a project and **enable the Google Calendar API**.
3. Configure the **OAuth consent screen**: External, add yourself as a *test user*, add the scope `.../auth/calendar.readonly`.
4. **Credentials → Create credentials → OAuth client ID**, type **Web application**, add the redirect URI from step 1.
5. Paste the Client ID into Dayframe and click **Connect Google Calendar**.

The redirect URI changes if the extension folder moves. Tokens live in `chrome.storage.session` (memory only). **Disconnect** revokes the token; Dayframe makes no Google requests while disconnected.
