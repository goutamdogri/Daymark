import { personal, measurement } from "./personal.ts";
import type express from "express";
import type { Express } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { db, transaction } from "./db.ts";

const label = z.string().trim().max(80);
const title = z.string().trim().min(1).max(150);
const metadata = z.object({
  title,
  project: label.default(""),
  category: label.default(""),
  tags: z.array(label.min(1)).max(30).default([]),
});
const interval = z.object({
  start_at: z.iso.datetime({ offset: true }),
  end_at: z.iso.datetime({ offset: true }),
});
const resultName = z.string().trim().min(1).max(64);
const entry = metadata.extend({
  measurements: z.array(measurement).max(50).default([]),
  notes: z.string().max(4000),
  outcomes: z
    .array(
      z.object({
        unit: resultName,
        value: z.number().min(0).max(1e12),
      }),
    )
    .max(20),
  intervals: z.array(interval).min(1).max(200).optional(),
});
const target = z.object({ id: z.uuid(), revision: z.uuid() });
const command = z.object({
  version: z.uuid(),
  action: z.enum(["start", "stop", "pause", "resume", "switch"]),
});
const stale = "This activity has changed. Refresh and try again.";
class Conflict extends Error {}
const columns = `id,measurements,title,notes,project,category,tags,start_at,end_at,outcomes,revision,state,
 (SELECT json_agg(json_build_object('start_at',lower(r),'end_at',upper(r)) ORDER BY lower(r)) FROM unnest(active) r) AS intervals`;

// Serialize every write for the same owner, including manual edits during a break.
function locked<T>(
  owner: string,
  run: (c: PoolClient, version: string) => Promise<T>,
) {
  return transaction(async (c) => {
    const {
      rows: [account],
    } = await c.query(
      "UPDATE accounts SET activity_version=gen_random_uuid() WHERE id=$1 RETURNING timer_version",
      [owner],
    );
    return run(c, account.timer_version);
  });
}
async function checkOverlap(c: PoolClient, owner: string, id: string) {
  const {
    rows: [overlap],
  } = await c.query(
    `SELECT other.title,lower(span) AS start_at,upper(span) AS end_at
 FROM entries candidate JOIN entries other ON other.owner=candidate.owner AND other.id<>candidate.id
 CROSS JOIN LATERAL unnest(other.active) span
 WHERE candidate.owner=$1 AND candidate.id=$2 AND other.deleted_at IS NULL AND other.active && candidate.active AND candidate.active && span LIMIT 1`,
    [owner, id],
  );
  if (overlap)
    throw new Conflict(
      `Overlaps “${overlap.title}” (${overlap.start_at.toISOString()} – ${overlap.end_at?.toISOString() ?? "running"}).`,
    );
}
export function activities(app: Express) {
  personal(app);
  app.get("/api/entries", async (req, res) => {
    const from = z.iso.datetime({ offset: true }).parse(req.query.from),
      to = z.iso.datetime({ offset: true }).parse(req.query.to);
    if (
      Date.parse(to) <= Date.parse(from) ||
      Date.parse(to) - Date.parse(from) > 26 * 3600000
    )
      return res.sendStatus(400);
    res.json(
      (
        await db.query(
          `SELECT ${columns} FROM entries WHERE owner=$1 AND deleted_at IS NULL AND active && tstzrange($2,$3,'[)') ORDER BY start_at DESC`,
          [res.locals.session.owner, from, to],
        )
      ).rows,
    );
  });
  app.get("/api/history", async (req, res) => {
    const known = z.uuid().optional().parse(req.query.known);
    const {
      rows: [data],
    } = await db.query(
      `SELECT preferences, preference_version AS settings_version,goal_versions AS goals,activity_version AS snapshot,timer_version AS version,archived_projects AS archived,result_templates AS templates,clock_timestamp() AS now,
 COALESCE((SELECT json_agg(e ORDER BY e.start_at DESC) FROM (SELECT ${columns} FROM entries WHERE owner=$1 AND deleted_at IS NULL) e),'[]') AS entries
 FROM accounts WHERE id=$1 AND activity_version IS DISTINCT FROM $2::uuid`,
      [res.locals.session.owner, known],
    );
    if (!data) return res.sendStatus(204);
    res.json(data);
  });
  app.post("/api/result-templates", async (req, res) => {
    const owner = res.locals.session.owner;
    const { name, pinned } = z
      .object({ name: resultName, pinned: z.boolean() })
      .parse(req.body);
    const templates = await locked(owner, async (c) => {
      const {
        rows: [account],
      } = await c.query<{ result_templates: string[] }>(
        "SELECT result_templates FROM accounts WHERE id=$1",
        [owner],
      );
      const names = account.result_templates;
      const index = names.findIndex(
        (n) => n.toLowerCase() === name.toLowerCase(),
      );
      if (pinned && index === -1) {
        if (names.length >= 100)
          throw new Conflict(
            "Unpin a template before saving another. You can pin up to 100.",
          );
        names.unshift(name);
      } else if (!pinned && index !== -1) names.splice(index, 1);
      await c.query("UPDATE accounts SET result_templates=$2 WHERE id=$1", [
        owner,
        names,
      ]);
      return names;
    });
    res.json(templates);
  });
  app.post("/api/timer", async (req, res) => {
    const owner = res.locals.session.owner;
    const { action, version } = command.parse(req.body);
    const result = await locked(owner, async (c, current) => {
      if (version !== current)
        throw new Conflict(
          "Timer already changed. The latest state has been loaded.",
        );
      const {
        rows: [timer],
      } = await c.query(
        "SELECT id,state FROM entries WHERE owner=$1 AND state<>'finished'",
        [owner],
      );
      const {
        rows: [{ now }],
      } = await c.query(
        "SELECT date_trunc('milliseconds',clock_timestamp()) AS now",
      );
      if (action === "start" ? !!timer : !timer) throw new Conflict(stale);
      if (timer) {
        if (
          (action === "pause" && timer.state !== "running") ||
          (action === "resume" && timer.state !== "paused")
        )
          throw new Conflict(stale);
        const state =
          action === "resume"
            ? "running"
            : action === "pause"
              ? "paused"
              : "finished";
        const { rowCount } = await c.query(
          `UPDATE entries SET
 active=CASE WHEN $3='running' THEN active + tstzmultirange(tstzrange($2,NULL,'[)'))
 ELSE active * tstzmultirange(tstzrange(NULL,$2,'[)')) END,
 end_at=CASE WHEN $3='running' THEN NULL ELSE coalesce(end_at,$2) END,
 state=$3,revision=gen_random_uuid()
 WHERE id=$1 AND owner=$4 AND NOT EXISTS (SELECT 1 FROM unnest(active) r WHERE lower(r)>=$2)`,
          [timer.id, now, state, owner],
        );
        if (!rowCount) throw new Conflict("Please try again in a moment.");
      }
      if (action === "start" || action === "switch") {
        const e = metadata.parse(req.body);
        const created = await c.query(
          `INSERT INTO entries(owner,title,notes,outcomes,start_at,active,state,project,category,tags)
 VALUES($1,$2,'','[]',$3,tstzmultirange(tstzrange($3,NULL,'[)')),'running',$4,$5,$6) RETURNING id`,
          [owner, e.title, now, e.project, e.category, e.tags],
        );
        await checkOverlap(c, owner, created.rows[0].id);
      } else if (action === "resume") await checkOverlap(c, owner, timer.id);
      await c.query(
        "UPDATE accounts SET timer_version=gen_random_uuid() WHERE id=$1",
        [owner],
      );
      return {
        finished: action === "stop" || action === "switch" ? timer.id : null,
      };
    });
    res.json(result);
  });
  app.post("/api/entries", async (req, res) => {
    const owner = res.locals.session.owner,
      e = entry.parse(req.body);
    const edit = req.body.id === undefined ? null : target.parse(req.body);
    const parts = e.intervals ?? [interval.parse(req.body)];
    const spans = parts.map((part, i) => {
      const start = Date.parse(part.start_at),
        end = Date.parse(part.end_at);
      if (
        end <= start ||
        end > Date.now() ||
        (i && start < Date.parse(parts[i - 1].end_at))
      )
        throw new Conflict(
          "Enter active intervals in order, ending no later than now.",
        );
      return (
        "[" +
        new Date(start).toISOString() +
        "," +
        new Date(end).toISOString() +
        ")"
      );
    });
    const values = [
      owner,
      e.title,
      e.notes,
      parts[0].start_at,
      parts.at(-1)!.end_at,
      JSON.stringify(e.outcomes),
      "{" + spans.join(",") + "}",
      e.project,
      e.category,
      e.tags,
      JSON.stringify(e.measurements),
    ];
    await locked(owner, async (c) => {
      const saved = edit
        ? await c.query(
            `UPDATE entries SET title=$2,notes=$3,start_at=$4,end_at=$5,outcomes=$6,active=$7,project=$8,category=$9,tags=$10,measurements=$11,revision=gen_random_uuid()
 WHERE owner=$1 AND id=$12 AND revision=$13 AND state='finished' AND deleted_at IS NULL RETURNING id`,
            [...values, edit.id, edit.revision],
          )
        : await c.query(
            `INSERT INTO entries(owner,title,notes,start_at,end_at,outcomes,active,project,category,tags,measurements) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
            values,
          );
      if (!saved.rowCount) throw new Conflict(stale);
      await checkOverlap(c, owner, saved.rows[0].id);
    });
    res.sendStatus(204);
  });
  app.post("/api/entries/visibility", async (req, res) => {
    const owner = res.locals.session.owner;
    const { id, revision, restore } = target
      .extend({ restore: z.boolean() })
      .parse(req.body);
    const result = await locked(owner, async (c) => {
      const changed = await c.query(
        `UPDATE entries SET deleted_at=CASE WHEN $4 THEN NULL ELSE now() END,revision=gen_random_uuid()
 WHERE owner=$1 AND id=$2 AND revision=$3 AND state='finished' AND (deleted_at IS NOT NULL)=$4 RETURNING id,revision`,
        [owner, id, revision, restore],
      );
      if (!changed.rowCount) throw new Conflict(stale);
      if (restore) await checkOverlap(c, owner, id);
      return changed.rows[0];
    });
    res.json(result);
  });
  app.post("/api/projects/archive", async (req, res) => {
    const { project, archive } = z
      .object({ project: label.min(1), archive: z.boolean() })
      .parse(req.body);
    await db.query(
      `UPDATE accounts SET activity_version=gen_random_uuid(),archived_projects=CASE WHEN $2 THEN array_append(array_remove(archived_projects,$1),$1) ELSE array_remove(archived_projects,$1) END WHERE id=$3`,
      [project, archive, res.locals.session.owner],
    );
    res.sendStatus(204);
  });
  app.use(
    "/api",
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err instanceof Conflict)
        return res.status(409).json({ error: err.message });
      next(err);
    },
  );
}
