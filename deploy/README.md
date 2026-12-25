# Daymark release and recovery

## Local verification

Use Node.js 26, PostgreSQL server tools with pg_virtualenv, OpenSSL and Chromium. Run `npm ci`, then `npm run test:release`. If Chromium is installed separately, set CHROME to its executable. Tests build the app and use temporary PostgreSQL clusters, temporary TLS credentials, local mail capture and synthetic accounts. The test browser accepts the temporary certificate for the local run.

The suite checks authentication and recovery, encrypted restore, report totals, keyboard focus, connection retry, two-tab expiry and a 360-pixel annual report. For a device check, review a full year on a phone, rotate the screen, scroll to December, open the month and return to the chart. Check the OTP, editor and report controls with the onscreen keyboard.

## Backup and recovery

Daymark archives contain accounts, password hashes, preferences, goal versions, templates and all entries, including soft deletions and timer state. Sessions, refresh tokens and email codes are excluded. A restore requires fresh sign-in. A running timer remains open from its original start, so review it after downtime.

1. Provision DAYMARK_BACKUP_KEY once with 32 random bytes encoded as 64 hex characters. For example, run `openssl rand -hex 32` in a private terminal and store the result in a secret manager. Keep a recoverable copy separate from the archives. Losing the key makes recovery impossible.
2. Supply the key through the environment. Run `npm run backup -- /private/archive-directory` with the intended source DATABASE_URL exported or configured in .env.database. The command prints the completed file path. The backup uses a read-only snapshot, gzip and authenticated AES-256-GCM encryption. The directory must support hard links. This personal-scale format holds the snapshot in memory.
3. Store encrypted copies off-host and keep the matching migration revision. Monitor job failures, disk space and the age of the newest verified copy. The supplied timer runs daily around 03:00 UTC when enabled. It leaves retention and off-host transfer to the operator.
4. To recover, provision a separate, empty database with the same migration set and application role. Keep the app stopped on that destination. Explicitly export its DATABASE_URL and the matching DAYMARK_BACKUP_KEY. The restore command does not load .env.database. Verify the destination before running `DAYMARK_RESTORE_EMPTY=yes npm run restore -- /private/archive-directory/FILE.dmbackup`.
5. Restore authenticates the archive, locks the target tables and inserts both datasets in one transaction. If the target is occupied, provision a fresh one. Check account and entry counts, sign in and compare a known report and goal before directing traffic to the recovered database. Keep the original database intact until verification is complete. Reapply password resets and deletions made after the snapshot before reopening access.
6. Run `npm run test:recovery` for a disposable drill. Periodically rehearse a real archive in an isolated destination with outbound mail disabled.

## Optional Linux deployment

The files here are templates. Nothing installs a service or schedules a backup during local development or testing.

- Build with `npm ci && npm run build` in /opt/daymark. Keep the release read-only for the daymark and daymark-backup service users. Both need the runtime dependencies, including tsx, and Node at /usr/bin/node.
- Provide root-only /etc/daymark/app.env with APP_ORIGIN (canonical HTTPS origin without trailing slash), DATABASE_URL, MAIL_FROM and GMAIL_APP_PASSWORD. Use /etc/daymark/backup.env for DATABASE_URL and DAYMARK_BACKUP_KEY. Keep these files out of source control.
- Replace the example hostname in Caddyfile. Use one local reverse proxy terminating TLS and replacing forwarded client headers. Keep Node bound to loopback. Set up DNS, proxy request limits, monitoring and certificate renewal before public access.
- Install the service and timer files in /etc/systemd/system on the chosen host. Reload systemd, start daymark.service, and verify the HTTPS site and proxy. GET /healthz returns 204 while the process responds. GET /readyz returns 204 when the application schema is readable and 503 on a database error.
- Test daymark-backup.service once and verify its archive in /var/lib/daymark-backup before enabling daymark-backup.timer. Monitor both units. Run a sign-in, log and report smoke test with a dedicated test account.
- For rollback, keep the previous build and migration revision. Stop new writes and revert the application only if the database is compatible. Otherwise recover into a separate destination and reconcile post-backup changes before switching over.
