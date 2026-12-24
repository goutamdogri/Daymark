# Progress Tracker development plan

Build a private React app that answers three questions for any date range. **What did I do? How long did it take? What did I accomplish?** Start with a timer, manual entries and one report that lets you inspect every total.

**Core requirement.** Track both effort and results from the first release. Each activity records time spent and supports one or more outcomes, such as 3 hours of study and 8 problems solved. Show both side by side in every report. Allow a session to be saved before its results are known, and distinguish a missing result from a recorded zero.

## A week in the app

Suppose you set two weekly study goals, 5 hours and 10 problems solved. On Monday, start “Practice arrays,” pause for lunch, then stop after 75 active minutes. Record 3 problems solved and a note about where you got stuck.

By Friday you have logged 4 hours and solved 8 problems. The weekly report shows **4 of 5 hours** and **8 of 10 problems**, with 1 hour and 2 problems remaining. Select the 4 hours to see the sessions. Correct a forgotten timer there and the totals update. A faster week can still be a successful week.

## Screens and daily use

- **Today** — Start with just an activity title or repeat a recent activity. Pause, resume, switch or stop. Show today’s timeline, running time and selected goals. Let the user add a missed session by start and end time or start and duration.

- **History** — Search titles and notes, filter by project, category and tags, and edit, duplicate or delete with undo. Show conflicting intervals before saving. Archive old projects without losing their history.

- **Reports** — Put the date range and filters above the summary, trend chart, category breakdown and underlying entries. Selecting a point or category narrows the entries. Preserve filters when returning from an edit. Offer an accessible table and CSV export with the same scope.

- **Goals** — Choose a time or outcome target, a project or category, and a daily, weekly, monthly, yearly or fixed period. Show actual, target and remaining amount. Save goal changes with effective dates so past reviews retain their original targets.

- **Customize** — Manage categories, colors, projects, tags, activity templates, optional fields, dashboard cards, saved reports, theme, time zone, week start and time format. Provide defaults and a reset for layout preferences that leaves logs intact.

## What each report shows

| Period | Default view                                       | Review question                                   |
| ------ | -------------------------------------------------- | ------------------------------------------------- |
| Day    | Timeline and breaks                                | Where did my time go?                             |
| Week   | Daily bars and goal totals                         | Which days moved me toward my goals?              |
| Month  | Calendar and weekly totals                         | How consistently did I practice?                  |
| Year   | Monthly trends by project                          | How did my priorities change?                     |
| Custom | Inclusive start and end dates, adjustable grouping | What happened during this project or exam period? |

Use one calculation for every view. Show active time, distinct sessions, active days, average time per selected day including zero days, and compatible outcome totals. Count a session once across pauses. Present missing outcome data as unrecorded. Never add different units together.

**Comparisons.** Default to the previous calendar period for completed presets and the preceding equal number of days for custom dates. For an ongoing week, compare through the same weekday and local time last week. Label both ranges and show absolute change when the baseline is zero. Allow a second custom range. Label partial goal periods and keep the full target visible.

**Time boundaries.** Store UTC instants. Convert local dates to a start and an exclusive next-day boundary in the selected time zone. Sum only the part of each active interval inside each bucket, excluding pauses. Round after summing. A 23:40–00:20 session contributes 20 minutes to each day and 40 minutes to the combined range. Assign outcomes once at their recorded timestamp.

**Trustworthy totals.** Allow one active or paused timer per account. Persist transitions on the server so closing the browser or switching devices retains the timer. Flag unusually long sessions for review. Reject overlapping active intervals by default. Multiple tags can match one entry, so count it once in totals and label tag breakdowns as overlapping.

## How customization works

Keep title and timing universal. Let users add fields such as pages read, problems solved, focus rating or a reflection. Each definition has a type, optional unit and aggregation rule. Sum counts, average ratings and show text in history. Version incompatible changes so old units retain their meaning. Templates select which fields appear for each activity.

A saved report stores the filters, grouping, comparison, visible metrics and date rule. “This week” moves forward automatically. A fixed exam preparation range stays fixed. Dashboard cards can use these reports and be reordered, hidden or restored.

## Proposed React architecture

Use React with TypeScript and Vite for the responsive interface, a Node.js TypeScript API and PostgreSQL. Serve the app and API from the same origin over HTTPS. Keep this as one deployable application with database migrations and automated backups.

- **Accounts and sessions** — Users, preferences, device sessions and refresh token history. Derive ownership from the authenticated session. Apply ownership checks to every read, write, report and export.

- **Activity records** — Entries hold the title, notes, project, category and tags. Child intervals hold active time between starts and pauses. Timestamped measurements reference field definitions. Index intervals by owner and time. Enforce non-overlap and timer state inside database transactions.

- **Goals and views** — Store goal versions, templates, saved report definitions and dashboard preferences per account. Calculate reports from source entries initially. Add summaries only if performance tests show a need.

- **API** — Group routes under /auth, /entries, /timer, /reports, /goals and /settings. Make timer actions safe to retry. Use one reporting service for charts, details and exports, with a consistent cutoff time for running timers.

## Email and password sign-in

1. Register with email and password, verify email and reset passwords with single-use six-digit codes that expire after ten minutes. Hash passwords with Argon2id, rate-limit attempts and use generic recovery responses. Follow the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

2. On login, create a device session. Return a short-lived opaque access token held in React memory and a single-use refresh token in a Secure, HttpOnly, SameSite cookie. Store only token hashes server-side. Proposed defaults are 10 minutes for access, 7 days of inactivity and a 30-day absolute session limit.

3. On reload or access expiry, refresh once. In one database transaction, consume the refresh token, invalidate the old access token and issue both replacements. Coordinate refresh across tabs to prevent simultaneous requests. Validate the request origin and protect cookie-based endpoints against CSRF.

4. If a consumed refresh token is reused, revoke that device’s token family and require sign-in. Keep other devices independent. Logout revokes the current session immediately. Password reset and “sign out everywhere” revoke all sessions. Use the rotation pattern in [RFC 9700, section 4.14.2](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14.2).

## Build order and release checks

| Milestone | Deliverable | Ready when |
| 1. Private daily log | Sign-in, rotation, manual entries with outcomes and Today | Two accounts cannot access each other’s data. Reused tokens fail and logout takes effect immediately. |
| 2. Reliable timer | Pause, resume, switch, history and corrections | A reload, retry or second tab cannot duplicate time. A paused lunch contributes zero minutes. |
| 3. Reports | All five ranges, effort and outcome totals, filters, chart details, comparisons and export | Totals reconcile across midnight, leap day, daylight saving changes, empty ranges and edited entries. |
| 4. Personal goals | Time and outcome targets, custom fields, templates and saved layouts | The study example works end to end. Changing a target preserves past reports. |
| 5. Release | Mobile and keyboard testing, recovery, backups and deployment | A backup restores successfully, session expiry works across tabs and a full year can be reviewed on a phone. |

**First usable version** includes milestones 1–3 with time and outcome tracking, basic categories, projects, tags and date preferences. Milestone 4 completes customization. The proposed scope assumes private accounts, online tracking and manual activity capture. Team features and automatic device monitoring are outside this plan.
