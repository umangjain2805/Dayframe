# Dayframe V2 — Feature guide

The **New Tab** stays focused on today. Everything detailed lives on the internal pages (`app.html`), reachable from the icons in the New Tab header (Focus & limits, Developer, Internships, Analytics) and the sidebar on every page.

- [New Tab dashboard](#new-tab-dashboard)
- [Deep Work](#deep-work)
- [Task-to-Unlock](#task-to-unlock)
- [Screen time and site limits](#screen-time-and-site-limits)
- [Shorts and Reels limiters](#shorts-and-reels-limiters)
- [When several restrictions apply](#when-several-restrictions-apply)
- [Developer module](#developer-module)
- [Internship tracker](#internship-tracker)
- [Heatmap, streaks and achievements](#heatmap-streaks-and-achievements)
- [Zen mode](#zen-mode)
- [Themes and personalization](#themes-and-personalization)
- [Analytics](#analytics)
- [Your data](#your-data)
- [Known limitations](#known-limitations)

---

## New Tab dashboard

All Dayframe 1.x widgets are unchanged in behavior: **Today's tasks**, **Pomodoro** (now with Deep Work), **Weekly habit tracker**, **Today's agenda**, **Quick notes**, **Quick links**, **Weekly productivity**, **Digital wellbeing**, plus search, greeting and clock. See the 1.x behavior notes in each section below where they changed.

**Optional widgets** (hidden by default, add them in edit mode): Activity heatmap, Streaks, Task-to-Unlock, Screen time today, DSA today, Internship pipeline. They're code-split, so hidden widgets cost nothing at load.

**Edit layout** (grid icon in the header, or Settings → Widgets & layout → Edit layout):
- Drag a widget anywhere to move it; others make room and everything snaps to a 24-column grid. Widgets can never overlap or cover each other.
- Drag the corner handle to resize. Each widget has a practical minimum (and maximum height) so content stays usable.
- **Hide** on any widget; **Add widget** lists hidden ones; **Restore default** resets layout and visibility.
- Keyboard: focus a widget's edit overlay (Tab), then arrow keys move it and Shift + arrows resize it. `Esc` leaves edit mode.
- The layout is saved in `settings.grid` and survives restarts. Row height adapts to the window height so the default layout fits one screen; narrow windows (< ~980 px of dashboard width) stack widgets in reading order.

**Tasks (changes):** the 🔑 button on a task row (or the *Mandatory task* switch in the editor, or *Mandatory* in the add-task options) marks it as mandatory for Task-to-Unlock. A 🔗 icon means the task came from a tracker ("Add to today").

**Agenda (changes):** today's interviews, application deadlines, follow-ups, project/milestone deadlines and a "Revise N problems" item appear alongside your events, timed tasks and Google events. Upcoming interviews and deadlines (7 days) show in *Upcoming*. Click one to open its tracker.

## Deep Work

Deep Work runs **on the existing Pomodoro timer**, so there is exactly one timer, one reliable alarm-based completion and one focus history.

- **Start:** Pomodoro widget → shield button → *Deep work · 25 / 50 / 90 min* or a custom length (5–240 min), optionally **strict**. Also from the Deep Work page and Zen mode.
- **Blocking:** while the session runs (and while it's paused), every site on the **blocklist** is blocked in every tab and window. Default list: YouTube, Instagram, Facebook, X/Twitter, Reddit, TikTok, Netflix, Prime Video, Hotstar, Twitch, Snapchat, Pinterest, 9GAG. Editable on the Deep Work page.
- **Allowlist:** domains that stay reachable during focus even when a parent domain is blocked, e.g. allow `music.youtube.com` while blocking `youtube.com`. The allowlist only affects focus blocking, never Task-to-Unlock or limits.
- **Pomodoro integration:** *Block sites during every Pomodoro focus* makes plain focus phases block too (while running).
- **Blocking page:** shows the site, remaining time with a progress bar, and — for non-strict sessions — *Allow 5 minutes* after a 10-second pause. Refreshing it does nothing; it returns to the site by itself when the session ends.
- **Strict mode:** no pause, reset, mode switch or early end; no temporary exceptions; the blocklist can't be shortened and the allowlist can't be edited until the session ends.
- **Scheduled sessions:** name, weekdays, start time and length (optionally strict). The service worker starts them on time even if no Dayframe tab is open, and also if the browser starts in the middle of a window (for the remaining time). Each occurrence starts once, so ending a non-strict scheduled session early sticks.
- **History:** only **completed** sessions are recorded (`deep: true`), counting towards focus time, the focus goal, the deep-work streak, analytics and achievements. Ending early records nothing.
- **Reliability:** state lives in storage with an absolute end time; the worker's alarm completes it exactly once across tabs, browser restarts and worker restarts.

## Task-to-Unlock

- **Rules** (Task-to-Unlock page): on/off, locked sites (default YouTube, Instagram, Netflix, Reddit, X/Twitter), *Require all mandatory tasks*, optional *Minimum tasks completed* (any tasks today) and *Minimum focus time* (completed sessions today). All configured requirements must be met.
- **Mandatory tasks:** today's tasks marked 🔑. Mandatory **recurring** tasks count every day — even before today's occurrence has been created (i.e. if no Dayframe page was opened yet today), so skipping the dashboard isn't a loophole. With *Require mandatory tasks* on and no mandatory tasks today, that requirement is considered met.
- **Blocking page:** shows each requirement's progress and the pending tasks with checkboxes — tick them there and the site opens automatically.
- **Daily reset:** requirements are evaluated for the local date, so everything resets at local midnight (the worker re-checks every minute, which also covers timezone changes).
- **Strict mode:** loosening changes (turning it off, removing sites, dropping a requirement, lowering a minimum, leaving strict mode) are scheduled for **tomorrow** and shown as pending; tightening applies immediately. Today's open mandatory tasks can't be deleted, un-marked or moved to another day. No temporary exceptions.
- **Multiple tabs / refreshes:** blocking is enforced by the browser for every request, so other tabs and refreshes can't get around it.

## Screen time and site limits

- **What is measured:** time with a Dayframe-visible site in the **active tab of the focused browser window**, while you are **active** (no input for *Idle after* seconds = idle, default 120 s) and the **screen is not locked**. Optionally, idle time still counts while the tab is playing audio (lectures, videos). When idle is detected, the idle period itself is not counted. Any single credit is capped at 90 s, so sleep/suspend gaps are never counted. Time crossing midnight is split between the two days.
- **This browser only.** Dayframe never measures system-wide screen time or other apps.
- **Requires site access** (to read the active tab's URL). Without it, the page explains how to enable it.
- **Views:** day, week (Mon–Sun) and 30-day ranges with previous/next navigation; totals, daily average, productive/neutral/distracting split, stacked daily chart, most-used sites. History is kept for about 400 days.
- **Classification:** a built-in list (e.g. GitHub/LeetCode/docs = productive, YouTube/Instagram/Reddit = distracting, everything else neutral). Change any site's category from *Most used sites*; your choice applies to its subdomains too.
- **Daily site limits:** any domain, 1–1440 min/day (subdomains count toward their parent). A notification and a small in-page banner appear **5 minutes before** the limit (or at 80% for short limits); at the limit the site is blocked until local midnight. Non-strict limits allow *5 more minutes*; strict limits defer raising/removing to tomorrow and offer no extension.
- **Clearing history** keeps today (so it can't reset today's limits).

## Shorts and Reels limiters

**YouTube Shorts** (unchanged from 1.x, plus time limits): default **10 Shorts/day**; a Short counts after 3 s of active playback, once per day per video id; refreshes, loops, back-navigation and other tabs never double count; SPA navigation and infinite scroll are handled; regular YouTube is untouched; the 11th Short is paused and blocked with an overlay (no bypass button); resets at local midnight.

**Instagram Reels** (new): same rules for `instagram.com/reel/<code>` and the Reels tab (`/reels/<code>`, whose URL updates as you scroll). Requires Instagram access (Settings → Site access, or the Shorts & Reels page). Default 10 Reels/day.

**Time limits** (new, both platforms): optional daily watch-time limit in minutes. Once used up, every Short/Reel is blocked for the day. Watch time is measured only while a video is actually playing in a visible tab.

**Strict mode** (both): raising a limit, removing a time limit, turning the limiter off or leaving strict mode is scheduled for tomorrow. Reset settings, import and erase all follow the same rules.

## When several restrictions apply

Every active system is enforced independently and a site is blocked if **any** of them blocks it. The blocking page lists every reason (e.g. a focus session *and* pending mandatory tasks). An allowlist entry or temporary exception lifts only non-strict blocks of its own system; strict blocks are never lifted from the blocking page.

## Developer module

**DSA tracker** (`#/dsa`): add problems (title, platform, difficulty, topics from a list or custom, status, problem link, solution link, notes). Marking a problem *Solved* records the first solve for today and schedules revisions at **3, 7, 21 and 60 days**; *Revised* advances the schedule. Daily and weekly goals count first solves; the coding streak counts solves, revisions, project tasks and roadmap topics. Topic-wise progress, difficulty breakdown, search and filters. "Add to today" creates a linked task; completing it marks the problem solved (or revised when a revision is due).

**Learning** (`#/learning`): roadmaps → subjects → topics as checklists. Topics can be milestones, have notes and resource links, and can be added to today's tasks (completing the task checks the topic).

**Projects** (`#/projects`): status (planning/active/paused/shipped), deadline, GitHub repository link, description, milestones with due dates, tasks with due dates (add to today), progress, upcoming and overdue deadlines.

## Internship tracker

`#/internships`: company, role, location, application link, applied date, deadline, contact name/email, notes, status (**Saved, Applied, Online Assessment, Interview, Offer, Rejected**) with full status history, interviews (round, date, time), follow-up date.
- **Board** (drag cards between columns, or Alt + ←/→ on a focused card) and **Table** (sortable columns). Search across company/role/location/notes/contact, status filter chips, sort options.
- **Analytics:** applications, this week vs weekly goal, response rate, stages reached (funnel), offers, rejections, 8-week chart.
- **Reminders** (browser notifications, can be turned off in Settings → Modules): 30 minutes before a timed interview (09:00 for untimed ones), follow-ups at 09:00, application deadlines the day before and the day of, project deadlines, and a daily DSA revision summary. Reminders that are more than 6 hours late (browser was closed) are skipped rather than shown late.

## Heatmap, streaks and achievements

- **Heatmap:** one cell per day colored by the amount of recorded activity in the selected categories (**tasks, coding, focus sessions, habits**; toggle them). Intensity is relative to your busiest day in view; days with nothing recorded stay empty. Year, 13-week and week (table) views; hover for the day's breakdown.
- **Streaks:** task, coding, habit and deep-work streaks (current and longest). A streak survives until the end of today, so it isn't "broken" first thing in the morning.
- **Records & weekly goals:** most tasks/focus/coding in a day, best task week, consecutive weeks meeting the DSA, application and focus goals.
- **Achievements:** 25 milestones (e.g. 100 tasks, first Deep Work session, 50 problems, 7-day coding streak, first offer). Existing history is scanned silently on first run; afterwards one small card with a soft glow appears when you reach a new one (no sounds, no confetti, auto-dismissed). Can be turned off in Settings → Modules.

## Speak & Reflect

Practise spoken English on camera. Enter a topic (required), prepare for 30 seconds, then record up to 5 minutes. Review the video with timestamped notes (mistake, improve, went well), rate six skills from 1 to 5, and track streaks and score trends. Everything is local: recordings are kept in IndexedDB, never uploaded, and are removed 5 days after creation; you can also download or delete them sooner. Scores, topics and notes stay after the video is deleted. Camera and microphone access is requested by the browser the first time you record.

## Zen mode

`Z` (when not typing) or the ✦ header button. Shows a large timer (Pomodoro or Deep Work), the current priority (first unfinished task by priority), the clock and minimal controls (start/pause, start Deep Work, complete the task). `Space` starts/pauses, `Esc` or `Z` exits, the ⛶ button enters full screen (only on your click). The rest of the page is inert while it's open.

## Themes and personalization

Settings → Appearance: **Dark** (default charcoal & mint), **Light**, **AMOLED** (true black), **System**, **Custom** (base, background and card colors). Accent presets or any custom color. Background: plain, gradient presets, or your own photo with **blur**, **brightness** and **dim**. **Widget opacity** (translucent cards blur what's behind them). **Animations**: follow the OS, on, or reduced motion. The default name is **Umang**; existing names are kept.

## Analytics

`#/analytics`: 7 / 30 / 90 days or a custom range, each metric compared with the previous period of the same length (with direction-aware coloring: less distraction is good). Charts: tasks, focus minutes, screen time by category, Shorts and Reels, DSA solves, applications, habit consistency; long ranges are grouped by week. A full data table lists every day. All numbers come from locally recorded data.

## Your data

Settings → Your data:
- **Export JSON** includes every module (tasks, habits, events, notes, links, stats, settings, DSA, learning, projects, internships, achievements, background photo) **and** the usage history (Shorts, Reels, screen time). The running timer and temporary exceptions are device-local and not exported.
- **Import JSON** accepts 1.x and 2.x exports. Strict-mode settings are protected (an import can't loosen them today), and imported usage history is merged without replacing **today's** counts.
- **Reset settings** / **Erase all data** ask for confirmation and follow strict-mode rules; today's usage counts are kept.

## Known limitations

- **Bypassable by design.** Disabling/removing the extension, another browser or profile, or a private window (unless you allow Dayframe in private: `brave://extensions` → Dayframe → *Allow in Private*) avoids every restriction. Editing storage via DevTools can too. Strict mode is friction, not a lock.
- **Without site access:** blocked sites show the browser's generic error page instead of Dayframe's, already-open tabs on a newly blocked site aren't redirected (the next navigation or reload is blocked), screen time and the Reels limiter are unavailable.
- **Screen time** is browser-only. Time in tabs Dayframe can't see (browser settings pages, other extensions' pages) isn't counted. Detection of idle relies on the OS idle signal. Up to a minute of activity may be credited a little late (1-minute heartbeat); site limits use a precise alarm at the exact moment the limit is reached while you're on that site.
- **Limits and blocking granularity:** DNR rules block top-level page loads. A single-page app already open on a newly blocked site is redirected only with site access.
- **Shorts/Reels detection** relies on `/shorts/<id>` and `/reel(s)/<code>` URLs and standard `<video>` elements. Previews in feeds, search results or Instagram's home feed aren't counted. Instagram may change its URLs; if it stops updating the URL while scrolling, Reels in the Reels tab would count only when opened directly.
- **Scheduled sessions and reminders** use `chrome.alarms` (≥ 30 s resolution) and run only while the browser is open. A schedule window that passes entirely while the browser is closed is skipped.
- **Achievements and streaks** only know what you record in Dayframe; DSA problems are entered manually (no platform scraping or APIs).
- **Unpacked install**: not published to a web store; Chromium may show a developer-mode reminder.
- **Storage:** `chrome.storage.local` (~10 MB). Screen-time history is pruned after ~400 days and Shorts/Reels history after 120 days; completed tasks older than 60 days are pruned from the list (their completions remain in statistics).
- **Sync between devices** is manual (export/import).
