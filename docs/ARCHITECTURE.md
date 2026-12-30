# Dayframe V2 — Architecture

## Overview

```
┌──────────────── extension pages (React 18 + TS + Tailwind) ────────────────┐
│ index.html  New Tab: grid dashboard, Zen mode, settings drawer              │
│ app.html    Internal pages (hash routes, each a lazy chunk)                 │
│ blocked.html Personal blocking page (web-accessible; DNR redirect target)   │
│        │ store.ts: one in-memory snapshot, one storage key per domain,      │
│        │ cross-tab sync via storage.onChanged with echo suppression          │
└────────┼────────────────────────────────────────────────────────────────────┘
         │ chrome.storage.local  (single source of truth, versioned schema)
┌────────┼──────────────── service worker (background.js) ────────────────────┐
│ migrations · Pomodoro/Deep Work completion · schedules · enforcer (DNR)     │
│ screen-time tracker · Shorts/Reels coordinators · reminders · permissions  │
│ alarms: pomodoro end, 1-min tick, schedule start, limit threshold, exception│
└────────┼────────────────────────────────────────────────────────────────────┘
         │ runtime messages (validated, sender-checked)
┌────────┴────────── content scripts (plain TS, IIFE) ────────────────────────┐
│ content-youtube.js (static)   content-instagram.js (registered on grant)    │
│ shared runtime: content/limiter.ts + tracker.ts + overlay.ts (shadow DOM)  │
└─────────────────────────────────────────────────────────────────────────────┘
```

Business logic lives in `src/lib/*` as pure, DOM-free, unit-tested functions shared by pages, the worker and content scripts. Chrome-specific glue lives in `src/background/*`, `src/services/*` and `src/hooks/*`.

### Source map

| Path | Responsibility |
| --- | --- |
| `src/lib/grid.ts` | Dashboard grid engine: 24 columns, clamping, collision resolution, compaction, legacy layout conversion |
| `src/lib/strict.ts` | Generic strict-mode box: tighten now, defer loosening to tomorrow, protect against reset/import |
| `src/lib/focus.ts` | Deep Work defaults, "is focus blocking?", schedule windows (incl. past midnight), next start |
| `src/lib/pomodoro.ts` | Timer state machine; Deep Work start/end, strict locking, deep completion |
| `src/lib/unlock.ts` | Task-to-Unlock evaluation (incl. virtual recurring mandatory tasks), strict merge for unlock/limit rules |
| `src/lib/enforcement.ts` | Combines all restriction systems into blocks; host matching; DNR rule compilation |
| `src/lib/screentime.ts` | Usage accumulation (midnight split), pruning, aggregation, categories |
| `src/lib/domains.ts` | Domain normalization/matching, default blocklists, built-in site categories |
| `src/lib/wellbeing.ts` | Shorts/Reels: platforms, ids, limits (count + time), strict rules, history |
| `src/lib/dsa.ts`, `projects.ts`, `internships.ts` | Tracker logic (spaced revisions, progress, funnel, filtering, upcoming items) |
| `src/lib/activity.ts`, `streaks.ts` | Daily activity map, heatmap cells, streaks, records, achievements |
| `src/lib/reminders.ts` | Which notifications are due (interviews, follow-ups, deadlines, revisions) |
| `src/lib/normalize.ts` | Defensive normalizers for every stored/imported shape |
| `src/storage/migrations.ts` | Versioned migrations with backup |
| `src/background/*` | Service worker: `service-worker.ts` (wiring), `enforcer.ts`, `screenTime.ts`, `scheduler.ts`, `permissions.ts` |
| `src/content/*` | Shorts/Reels limiter runtime |
| `src/features/*` | UI per feature (widgets and pages) |

## Storage & migrations

Each top-level domain is its own `chrome.storage.local` key, so writing tasks never rewrites settings, and every load passes through `normalize.ts` (corrupt or partial data falls back to defaults item-by-item instead of crashing).

| Key | Written by | Contents |
| --- | --- | --- |
| `schemaVersion` | migrations | `2` |
| `settings` | pages | everything configurable (see below) |
| `tasks`, `templates`, `habits`, `events`, `notes`, `links`, `stats`, `bgImage` | pages (`stats.focusSessions` also by the worker) | as in 1.x, plus `mandatory` and `link` on tasks, `mandatory` on templates, `deep` on focus sessions |
| `pomodoro` | pages + worker | timer state, plus `deep`, `strict`, `scheduleId` |
| `dsa`, `learning`, `projects`, `internships`, `achievements` | pages | new trackers |
| `allowances` | pages (blocking page) | temporary non-strict exceptions `{domain, until}` |
| `shorts`, `reels` | **worker only** | `{ days: { [date]: { ids, ms } } }` |
| `screentime` | **worker only** | `{ days: { [date]: { [host]: ms } } }` |
| `focusRuntime`, `reminderLog` | worker only | schedule occurrences already started; reminders already sent |
| `backup:v1` | migrations | snapshot of the 1.x data taken before migrating |

New settings fields: `appearance` (custom theme colors, blur, brightness, widget opacity, reduced motion), `grid` (layout), `reels`, `focus` (blocklist, allowlist, Pomodoro integration, defaults, schedules, daily goal), `unlock` and `limits` (**StrictBox**: `{ value, strict, pending: { value, strict, effectiveDate } | null }`), `screenTime`, `heatmapCategories`, `modules`. `wellbeing` gains `timeLimitMin`. The 1.x `layout` field is kept (unchanged) so a downgrade still finds it.

### Migration process

`runMigrations(adapter)` runs in the service worker on every start (install, update, browser start, worker wake) and in every page before the store loads:

1. Read the stored version. No marker + existing settings ⇒ v1; no data at all ⇒ fresh install (current).
2. If the data is from a **newer** version, do nothing (downgrade protection).
3. Save a snapshot of every key (except the photo) to `backup:v<old>`.
4. Apply each step `MIGRATIONS[n]` in order. **v1 → v2** rewrites every key through the V2 normalizers, which keep all existing values and add defaults:
   - the rows/columns layout is converted to grid items preserving column widths, stacking order and relative heights;
   - the user's hidden widgets stay hidden and the six new widgets start hidden;
   - tasks/templates get `mandatory: false`, `link: null`; focus sessions get `deep: false`;
   - wellbeing gets `timeLimitMin: 0`; new keys are created empty.
5. Write all keys and `schemaVersion: 2` in one `set`.

Migrations are idempotent, so the worker and an open page running them at the same moment converge on the same result. Importing a 1.x export goes through the same normalizers. Tested in `tests/v2-core.test.ts` (data preserved, backup present, arrangement preserved, idempotency, downgrade protection, corrupted storage).

## Service worker

Everything is re-derived from storage, so termination, browser restarts and extension updates are safe.

- **Boot** (each worker start, memoized): migrations → idle interval → ensure the 1-minute tick alarm → register optional content scripts → complete a due Pomodoro → start a due schedule → prune Shorts/Reels → sync restrictions → resume screen-time tracking.
- **Pomodoro / Deep Work:** an alarm at `endsAt` runs the serialized `processPomodoro`, which completes the phase exactly once and records the session (`deep` flag). Strict sessions are enforced in the pure state machine (pause/reset/switch return the same state).
- **Schedules:** at each tick or schedule alarm, `activeScheduleWindow` decides whether a window is running; an occurrence key is stored when started. An alarm is set at the next start.
- **Enforcer:** on any relevant storage change (debounced 120 ms), the tick, an exception expiry or a limit threshold, it reads settings, timer, tasks, templates, stats, exceptions and today's screen time, runs `computeBlocks`, compiles rules with `buildDnrRules` and replaces all dynamic DNR rules atomically (only if they changed). Tabs already on a blocked site are sent to the blocking page.
  - With host access to a domain the rule **redirects** main-frame requests to `blocked.html#<original URL>`; without it the rule is a plain **block** (DNR redirects require host permission).
  - One rule per system and access type (≤ 6 rules), with `excludedRequestDomains` for the Deep Work allowlist.
- **Blocking page:** evaluates the same pure functions for its host every second; when nothing blocks the host any more it asks the worker to sync and returns to the original URL. Refreshing it is harmless.
- **Screen time:** events (tab activated/updated/removed, window focus, idle state, tick, limit alarm) close the open segment and start a new one, serialized through one promise chain. The open segment is kept in `chrome.storage.session`.
- **Shorts/Reels coordinators:** single writers of `shorts`/`reels`; every count/time/import/clear is serialized through one queue and re-reads storage.
- **Reminders:** at each tick, `planReminders` + `dueReminders`; sent ids are remembered.
- **Messages:** typed and validated (`lib/messages.ts`); content-script messages are accepted only from YouTube/Instagram URLs for their own platform, and page-only messages only from extension pages.

## Permissions

See the table in the README. Design choices:
- **`declarativeNetRequest` (not `…WithHostAccess`)**: plain blocking works without any host permission; redirects use host access only where granted.
- **Optional host access** is requested only from a click (`chrome.permissions.request` needs a user gesture) and can be revoked in Settings → Site access. The worker reacts to `permissions.onAdded/onRemoved` (re-registers scripts, recompiles rules, restarts tracking).
- **Instagram** is an optional origin; the Reels script is registered with `chrome.scripting.registerContentScripts` only after it's granted, so V2 adds no new install-time host warning beyond YouTube (as in 1.x).
- **No `tabs` permission**: tab URLs are visible only for granted hosts.
- **`blocked.html` is web-accessible** (required for DNR redirects to an extension page). A site could detect that Dayframe is installed by probing that URL; it reveals nothing else.
- **CSP**: `script-src 'self'; object-src 'self'`. No inline scripts (the first-paint theme hint is the external `theme-init.js`), no remote code, no `eval`.

## Performance

- New Tab loads only core widgets; optional widgets, Zen mode, Recharts (~400 KB) and every internal page are separate lazy chunks.
- `screentime`, `shorts` and `reels` are read lazily by the components that need them; the New Tab never loads screen-time history unless the screen-time widget is shown.
- Aggregations (`activityByDate`, heatmap, streaks, achievements) are single passes, memoized on their inputs.
- Measured numbers are in [TESTING.md](TESTING.md#performance).

## Reliability notes

| Situation | Handling |
| --- | --- |
| Multiple tabs/windows | One storage snapshot per page, live via `onChanged`; restrictions are enforced by the browser for every tab; single-writer coordinators for usage |
| Browser restart / extension update | All state in `chrome.storage.local`; boot recomputes rules, schedules, timers; migrations on update |
| Worker termination | Alarms wake it; segment kept in session storage; every operation re-reads storage |
| Page refreshes | Blocking is network-level; Shorts/Reels ids are deduplicated per day |
| Midnight / timezone change | Everything is keyed by local date and re-evaluated by the 1-minute tick; overlays watch the date |
| Idle / locked | `chrome.idle` stops screen-time credit; idle period subtracted |
| Conflicting restrictions | All systems enforced; exceptions/allowlists only lift their own non-strict system |
| Empty/corrupted storage | Normalizers per item; migrations survive garbage |
| Disabled modules / missing permissions | Modules hide UI only (data kept); missing access falls back to plain blocking with an explanation |
| YouTube/Instagram DOM changes | Detection uses only URLs and standard `<video>` elements |
