# Dayframe V2 — Testing

Run everything with `npm run check` (lint → typecheck → unit tests → build → both browser suites).

## Latest results (2026-12-30, Windows 11, Node 22.19, installed Brave, headless)

| Step | Result |
| --- | --- |
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | 0 errors |
| `npm test` | **122 / 122** passed (8 files) |
| `npm run build` | OK (pages, service worker, 2 content scripts) |
| `scripts/e2e-shorts.mjs` (1.x regression suite) | **15 / 15** passed |
| `scripts/e2e-v2.mjs` (V2 suite) | **18 / 18** passed on the final build (and 4 consecutive clean runs just before the final UI polish) |

## Unit and integration tests (Vitest)

| File | Covers |
| --- | --- |
| `tests/v2-core.test.ts` | v1→v2 migration (data kept, backup, arrangement and hidden widgets kept, idempotent, downgrade protection, corrupted storage); grid engine (300 random moves/resizes with no overlaps, bounds and minimum sizes, push & compact, hidden widgets, corrupted layouts, legacy conversion); strict-mode boxes (tighten now / defer loosening, site-limit merge, reset/import/erase protection); Task-to-Unlock (mandatory tasks, minimum tasks/focus, virtual recurring mandatory tasks, strict locking); restriction evaluator (focus + allowlist, Pomodoro integration, limits incl. subdomains, exceptions vs strict, DNR redirect vs block compilation); screen time (midnight split, categories, top sites, pruning, corrupt data); domains; Deep Work timer (deep completion, strict locking, schedules across midnight); export/import of all modules and history merge that never replaces today |
| `tests/v2-modules.test.ts` | Reels URL detection, time limits, strict time-limit rules, Reels coordinator with its own key/limit, refusing counts past time limit, message validation; DSA (first solves, revision schedule, un-solve, topics); internships (status history, applied date, funnel, response rate, filter/search/sort with empty dates last, upcoming items, reminders incl. stale and already-sent); activity map, heatmap intensity and future cells, streaks, records, achievements from real data only, project/roadmap progress and deadlines |
| `tests/wellbeing.test.ts`, `pomodoro.test.ts`, `tasks.test.ts`, `habits-dates.test.ts`, `storage.test.ts`, `utils.test.ts` | The 1.x suites, updated for V2 fields (the two legacy row/column move tests were replaced by the grid tests) |

## Browser tests (real Brave, DevTools protocol, no npm dependencies)

Fake sites are served by a local HTTPS server and mapped with `--host-resolver-rules`, so nothing touches the real internet.

**`e2e-shorts.mjs`** (unchanged from 1.x, run against the V2 build): regular videos untouched; counting after 3 s; swipes ignored; refresh/replay/back don't double count; pushState and silent replaceState scrolling; two windows share one allowance; the 11th Short is paused and blocked, `play()` undone, keyboard swiped swallowed; other tabs and direct links blocked; overlay content and buttons; regular videos after the limit; browser restart; midnight reset; strict mode through the real settings UI including *Reset settings*; dashboard renders and accepts a task.

**`e2e-v2.mjs`** (site access pre-granted in a copy of `dist/`, except the last scenario):
1. Fresh install: schema v2, defaults, 14 grid items, greeting uses *Umang*
2. Edit mode: add a widget, mouse drag to top-left, Shift+Arrow resize, no DOM overlap, restore default
3. Zen mode: `Z` opens it with timer and priority task, `Esc` closes it
4. Deep Work via the Pomodoro menu: an already-open Reddit tab is redirected; x.com blocked on navigation; GitHub allowed; redirect rule installed
5. Refreshing the blocking page keeps the block; allowlisted `music.youtube.com` reachable while `youtube.com` is blocked
6. Non-strict exception appears after 10 s, returns to the site, and the block resumes when it's removed
7. Ending the session returns the blocking page to the site and clears all rules
8. Strict session: no exception button, pause/reset/end disabled; completion records a 50-minute deep session and unblocks
9. Task-to-Unlock: site locked, pending task listed with progress, ticking it on the blocking page unlocks and logs the completion
10. Strict Task-to-Unlock through the real page UI: turning it off is deferred to tomorrow, un-marking today's mandatory task is refused, site stays locked
11. Screen time records active-tab time for the site
12. Strict daily site limit blocks with the countdown and no extension
13. Instagram Reels: registered script counts Reels after 3 s, the third Reel is paused and blocked, not counted
14. All ten internal pages render with zero runtime exceptions
15. DSA problem added through the UI is saved as solved; an interview appears in Today's agenda and on the Kanban board
16. Performance with a year of heavy history (see below)
17. Upgrade from 1.x-shaped storage: on worker start the data is migrated, kept, backed up, the old task shows and the hidden widget stays hidden
18. Without site access (real `dist/`): Deep Work still blocks with `ERR_BLOCKED_BY_CLIENT`, other sites load

### Issues found by these tests and fixed

- **Drag commit could use a stale position**: a fast release committed the preview from the last React render. The live drag is now mirrored in a ref and the release position is computed from the `pointerup` event.
- **Screen-time "clear history" wasn't serialized** with the tracker's writes; it now runs on the same chain (as does history import).
- Test-harness issues (not product bugs): the OS reports the machine idle after 2 minutes without human input, so the screen-time scenario uses a longer idle threshold (Dayframe correctly stops counting when idle); `chrome.runtime.reload()` unloads a command-line extension in headless mode, so the upgrade scenario restarts the browser instead (the same boot path as an update).

### Visual review

Screenshots of every page were captured in Brave at 1440×900 (and 820 px wide for the stacked layout, light and AMOLED themes) and reviewed. This found and fixed: the Deep Work 14-day bars rendering at zero height, wrapping stat tiles, an overshooting smoothed focus chart in Analytics (now bars), colliding month labels in the heatmap, and inconsistent date formatting.

## Performance

| Measurement | Result |
| --- | --- |
| New Tab initial payload | 403 KB JS+CSS (125 KB gzip), 19 files; Recharts and all internal pages excluded (lazy) |
| New Tab interactive (all 14 widgets shown) with a year of history: 2,190 task completions, 1,095 focus sessions, 365 days × 40 sites of screen time, 500 DSA problems, 300 applications (0.79 MB storage) | **235–390 ms** across runs (`performance.mark('dayframe:interactive')`, headless Brave on a laptop) |
| Service worker | 67 KB including its shared chunks; no React |
| Content scripts | ~25 KB each, sampling only on Short/Reel pages in visible tabs |
| Analytics page with the same data | Renders its charts (verified in the same scenario; the whole scenario incl. 3 New Tab loads took ~2 s) |

## Accessibility checks

Keyboard: every dashboard action is reachable (Tab into the edit overlay, arrows/Shift+arrows to move/resize, `Esc` exits), Kanban cards move with Alt+←/→, Zen mode traps focus and exits with `Esc`. Controls have labels (`aria-label`, roles for switches/checkboxes/radio groups/progress bars), charts are paired with tables (Analytics data table, Shorts/Reels history tables, heatmap week table), the category palette was validated for color-vision deficiency separation and contrast on both themes, and the reduced-motion setting (or OS preference) disables animations.

## Not covered by automated tests

- Real youtube.com / instagram.com pages (the suites use faithful fakes; 1.x was additionally checked once against live YouTube).
- Clicking the browser's own permission prompt (headless can't); the grant path is simulated by pre-granting in the manifest.
- Multi-hour timing (alarms over long periods), real OS sleep/lock cycles, and timezone changes (covered by pure-function tests and the 1-minute re-evaluation design).
- Screen readers beyond semantic markup.
