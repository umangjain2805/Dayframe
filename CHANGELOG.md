# Changelog

## Unreleased

### Added
- **Speak & Reflect**: enter a topic, prepare for 30 s, record up to 5 min with webcam and mic, then review with playback, timestamped mistake/improvement notes and self-assessment (confidence, fluency, grammar, clarity, eye contact, body language). Daily streaks and progress analytics, a dashboard widget and a module switch in Settings. Videos are stored only in IndexedDB, can be downloaded or deleted manually, and are deleted automatically 5 days after creation (on every Dayframe open and on the service worker heartbeat). Topics, scores, notes and history are kept after the video is gone.

## 2.0.0 — Dayframe V2: Personal Productivity OS

### Added
- **Deep Work** on the shared Pomodoro timer: 25/50/90/custom sessions, site blocklist and allowlist, blocking across all tabs and windows (declarativeNetRequest), personal blocking page with remaining time, optional blocking during every Pomodoro focus, scheduled sessions started by the service worker, strict mode (no pause/end/exception), session history, daily focus goal and streak.
- **Task-to-Unlock**: mandatory tasks (including recurring ones), locked entertainment sites, extra conditions (minimum tasks, minimum focus minutes), tick tasks on the blocking page to unlock, daily reset, strict mode with next-day loosening and locked mandatory tasks.
- **Screen time** (browser only): active tab of the focused window, idle/lock aware, audio option, midnight split, day/week/30-day views, productive/neutral/distracting classification with overrides, most-used sites, ~400 days of history.
- **Daily site limits** for any domain with a 5-minute warning (notification + in-page banner), blocking until midnight, strict mode.
- **Instagram Reels limiter** (optional Instagram access) and **daily watch-time limits** for Shorts and Reels.
- **Developer module**: DSA tracker (spaced revisions 3/7/21/60 days, goals, topics, difficulty, links, notes, streak), learning roadmaps (subjects, topics, milestones, resources, notes), projects (milestones, tasks, deadlines, GitHub link). Items can be added to today's tasks; completing the task completes the item.
- **Internship tracker**: Kanban and table views, search/sort/filter, interviews, follow-ups, deadlines, notifications, weekly goal, funnel and response-rate analytics.
- **Customizable dashboard**: 24-column grid with drag-to-move, resize handles, minimum sizes, collision-free placement, add/hide widgets, restore default, keyboard editing, responsive stacking.
- New optional widgets: activity heatmap, streaks, Task-to-Unlock, screen time today, DSA today, internship pipeline.
- **Activity heatmap** (year / 13 weeks / week, configurable categories), **streaks** (tasks, coding, habits, deep work), personal records, weekly-goal streaks and **25 achievements** with one subtle celebration.
- **Zen mode** (`Z` / `Esc`, optional full screen).
- **Themes**: AMOLED and custom themes, wallpaper blur and brightness, widget transparency, reduced-motion setting, first-paint theme hint.
- **Analytics page** combining tasks, focus, screen time, Shorts/Reels, DSA, applications and habits with ranges, previous-period comparison and a data table.
- Today's agenda shows interviews, application deadlines, follow-ups, project deadlines and DSA revisions.
- Reminder notifications for interviews, follow-ups, deadlines and revisions (can be turned off).
- Settings: modules on/off, site access (grant/revoke), more appearance controls.
- Export/import now cover every module and the Shorts/Reels/screen-time history (today's counts are never replaced).
- Internal pages (`app.html`) with sidebar navigation; New Tab header links.

### Changed
- Storage schema **v2** with a versioned migration framework; 1.x data is migrated automatically and backed up to `backup:v1`.
- The rows/columns layout became a grid; your 1.x arrangement and hidden widgets are preserved.
- The Shorts limiter runtime is shared with Reels (`content/limiter.ts`); YouTube behavior is unchanged.
- Strict-mode protection now covers Reels, Task-to-Unlock and site limits for reset, import and erase.
- Manifest: version 2.0.0, minimum Chrome 116, new permissions `declarativeNetRequest`, `idle`, `scripting`; optional host access; `blocked.html` web-accessible.

## 1.1.0
- Digital Wellbeing: YouTube Shorts daily limiter, blocking overlay, dashboard widget and strict mode.

## 1.0.0
- Initial release: tasks, Pomodoro, habits, agenda, notes, links, weekly analytics, search, themes, Google Calendar.
