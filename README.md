# Daymark

Daymark stores private accounts and daily logs in Supabase PostgreSQL. The Node API owns authentication and sends six-digit verification and recovery codes through Gmail SMTP. React never receives database or Gmail credentials.

## Account security

Open the account menu in the top right. Both actions require the current password and a six-digit code sent to the current inbox.

- **Change password** verifies the code before asking for a different password of at least 12 characters and confirmation.
- **Change email** also sends a second code to the proposed address. The current sign-in address stays active until both checks succeed. You need access to both inboxes.

Stay in the same tab. Each code expires after ten minutes and allows five attempts. Resending after one minute replaces the previous code. Completing a change preserves your account and activities, invalidates pending recovery codes, and signs out all devices. Daymark sends a security notice to the affected address or addresses. If you forgot your password, use **Forgot password?** on the sign-in screen.

## Timer and history

Start a timer from Today with a title or repeat a recent activity. Pause to exclude a break. Switch ends the current session and starts another at the same instant. Stop saves the session immediately. Choose **Add results or edit** to record outcomes, notes, project, category and tags. Daymark flags sessions with at least eight active hours for review.

Timers use server time. Keep an internet connection for timer actions. Closing a tab leaves the timer running. Open tabs sync changes through BroadcastChannel. Other devices check on focus and every 30 seconds while visible. A stale action refreshes the timer without applying the change twice.

History lists finished activities. Search titles and notes or combine project, category and tag filters. Choose a project to archive it or restore it. Archiving hides it from repeat suggestions and project autocomplete while keeping its history. Editing preserves breaks, and duplicating shifts a copy to a new time for review. Undo is available for the most recent deletion until another deletion or a page reload. Deleted entries remain soft-deleted in PostgreSQL.

The database stores each activity’s active intervals in a PostgreSQL timestamp multirange. Each interval includes its start and excludes its end. Today counts only the portion inside the selected calendar day. History totals include all matching sessions. Results count once on the last active day.

## Result templates

Choose **+ Add result** and type part of a result name to search your previously logged results. Select a suggestion or use the arrow keys and Enter. Star a name to pin it to your account immediately, even if you cancel the activity. Select a pinned name to enter a fresh amount. Unpinning removes the shortcut and keeps historical results intact.

## Reports

Open **Reports** to review a day, week, month, year or inclusive custom date range. Use the arrows to browse calendar periods. Filter by project, category, tag, title or notes. Choose a chart metric to switch between active time and a recorded result. The monthly calendar includes weekly totals, and the yearly time chart breaks months down by project.

Reports use the signed-in account’s activity snapshot and the selected calendar (browser time and Monday week starts by default). The daily average includes elapsed days with zero activity. Comparisons use the previous calendar period, matched to the current local time for ongoing periods. Custom dates default to the preceding equal number of days. Select **Custom dates** under **Compare with** to override the baseline.

Select a bar, calendar cell, timeline activity or category to narrow the activity table. Edit a finished activity directly there. **Export CSV** downloads those rows with clipped UTC intervals, exact active milliseconds and separate columns per result name. A blank result means unrecorded. **Clear selection** returns to all filtered rows.

## Goals and customization

Use **Goals → New goal** to set an hours target or select a result by name. For example, set weekly targets of 5 hours and 10 problems for the same study project. A 75-minute session with 3 problems leaves 3 hours 45 minutes and 7 problems. Pin goals to Today or use the review date to see earlier targets. Changes take effect when saved. Reports use the goal version at the end of the selected range and show the overlapping activity for its labeled goal window.

Under **Customize**, choose a theme, time zone, week start and clock format. Add colors to project, category and tag names. Create fields, then select them in an activity template. Choose that template in **Log activity**. Counts sum, ratings average across recorded values, and text appears in history and CSV exports. Removing a field keeps its original unit and values on previous entries.

In **Reports**, choose filters, comparison, visible metrics and chart settings, then select **Save report**. Current periods roll forward. Custom dates stay fixed. Open saved reports from Today or Reports. **Customize → Dashboard** lets you reorder, hide and reset cards without affecting your logs.

## Run locally

Use Node.js 24 or 26. Run `npm ci` and `npm run dev`, then open [localhost](http://localhost:5173). Keep .env and .env.database private. The development and production commands load both files. Exported variables take precedence.

### Connect Gmail

1. Set MAIL_FROM in .env to the Google account sending mail. Enable [2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification) for that account.
2. Create a [Google app password](https://myaccount.google.com/apppasswords) for Daymark. Save it as GMAIL_APP_PASSWORD in .env. Never use your ordinary Google password.
3. Run `npm run smtp:verify` to authenticate over TLS on smtp.gmail.com port 465 without sending mail. Restart the server after changing settings.

For signup or recovery, enter your email, verify the six-digit code in the same tab, then set a password. Signup opens Today immediately. Recovery returns to sign-in with your email filled in.

The code expires in ten minutes, allows five attempts and works once. Wait at least one minute before requesting another code. Password resets revoke every session. Development does not log codes.

### Database

The [Daymark project](https://supabase.com/dashboard/project/zxeolsedqcgxxogmpdod) uses a private daymark schema. The schema is defined by the migrations in supabase/migrations. The server uses the restricted daymark_api role through the Mumbai session pooler on port 5432, with certificate verification using the bundled Supabase CA. The password is provisioned separately from the migration. The API enforces account ownership. No client Data API grants are required.

On another machine, securely provision DATABASE_URL for that role in .env.database. The example file shows the format. Use a connection limit appropriate to the number of server instances. The app uses up to four connections per instance.

### Checks

- `npm run build` type-checks and builds the frontend.
- Run `npm test` for API checks and `npm run test:browser` for the built app. Install Chromium with `npx playwright install chromium` or set CHROME to an existing browser executable.
- Both commands require PostgreSQL server tools and `pg_virtualenv` (available in Debian/Ubuntu’s postgresql-common package). Each run creates a temporary cluster, applies the Supabase migrations, captures mail locally and removes the cluster on exit. Tests ignore DATABASE_URL.

## Release and recovery

Run `npm run test:release` for the complete local release check, including an encrypted backup and restore drill and HTTPS browser tests. The browser test also needs OpenSSL. See the [release and recovery guide](deploy/README.md) for backup keys, restore safeguards, health checks and optional deployment templates.

## Hosting

### Vercel and Render

React calls same-origin `/api/...` URLs. Set `BACKEND_URL` in Vercel Production to the API origin (currently `https://api.daymark.thowgri.in`) and redeploy after changes. Vercel builds the proxy rule in `vercel.ts`. Previews without a backend URL omit the proxy.

On Render, set `APP_ORIGIN` to the frontend origin (`https://daymark.thowgri.in`) for request validation and mail delivery. Set `DATABASE_URL` on Render. Use `/healthz` for liveness and `/readyz` for database readiness. Both return HTTP 204 on success.

Render Free blocks outbound SMTP. The API generates codes and calls the Vercel function at `/api/mail` over HTTPS. Set `MAIL_RELAY_KEY` on both hosts and keep `MAIL_FROM` and `GMAIL_APP_PASSWORD` on Vercel. Never prefix secrets with `VITE_`.

### Self-hosting

Set APP_ORIGIN to the public HTTPS origin without a trailing slash, plus DATABASE_URL, MAIL_FROM and GMAIL_APP_PASSWORD. Run `npm run build` and `npm start` behind a TLS reverse proxy to loopback port 5173 or the configured PORT. Configure proxy rate limiting, backups and mail delivery before public deployment.

Access tokens live in memory for 10 minutes. Refresh cookies rotate on use with a seven-day idle limit and a 30-day session limit. A replay revokes that session. Development HTTP cookies are for localhost only.
