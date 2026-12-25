import type { Express } from "express";
import { z } from "zod";
import { DateTime } from "luxon";
import { db } from "./db.ts";

const name = z.string().trim().min(1).max(80);
const label = z.string().trim().max(80);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const period = z.enum(["Day", "Week", "Month", "Year", "Custom"]);
const field = z.object({
  id: z.uuid(),
  name,
  kind: z.enum(["Count", "Rating", "Text"]),
  unit: z.string().trim().max(24),
});
export const measurement = field
  .extend({
    value: z.union([
      z.number().min(0).max(1e12),
      z.string().trim().min(1).max(1000),
    ]),
  })
  .refine((m) =>
    m.kind === "Text"
      ? typeof m.value === "string"
      : typeof m.value === "number" &&
        (m.kind !== "Rating" || (m.value >= 1 && m.value <= 5)),
  );
const dates = z.array(z.iso.date()).length(2);
const saved = z.object({
  id: z.uuid(),
  name,
  period,
  hiddenMetrics: z.array(z.string().max(40)).max(6).default([]),
  anchor: z.union([z.literal(""), z.iso.date()]),
  dates,
  group: z.enum(["Day", "Week", "Month", "Year"]),
  metric: z.string().max(160),
  comparison: z.enum(["Previous period", "Custom dates", "Off"]),
  baseline: dates,
  filters: z.object({
    project: label,
    category: label,
    tag: label,
    search: z.string().max(500),
  }),
});
function validZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return DateTime.now().setZone(zone).isValid;
  } catch {
    return false;
  }
}
const prefs = z.object({
  zone: z
    .string()
    .max(80)
    .refine((v) => !v || validZone(v)),
  sunday: z.boolean(),
  hour24: z.boolean(),
  theme: z.enum(["Light", "Dark", "System"]),
  labels: z
    .array(
      z.object({ kind: z.enum(["Project", "Category", "Tag"]), name, color }),
    )
    .max(300),
  fields: z.array(field).max(50),
  templates: z
    .array(
      z.object({
        id: z.uuid(),
        title: name,
        project: label,
        category: label,
        tags: z.array(name).max(30),
        fields: z.array(z.uuid()).max(50),
      }),
    )
    .max(100),
  reports: z.array(saved).max(50),
  cards: z
    .array(z.string().max(60))
    .max(60)
    .refine((a) => new Set(a).size === a.length),
  hidden: z.array(z.string().max(60)).max(60),
});
const goal = z
  .object({
    id: z.uuid(),
    name,
    period,
    metric: z.string().max(160),
    target: z.number().positive().max(1e12),
    project: label,
    category: label,
    start: z.iso.date(),
    end: z.iso.date(),
    pinned: z.boolean(),
    archived: z.boolean(),
  })
  .refine((g) => g.period !== "Custom" || g.end >= g.start);
export type Goal = z.infer<typeof goal> & { effective: string };
export type Preferences = z.infer<typeof prefs>;
export type Field = z.infer<typeof field>;
export type Measurement = z.infer<typeof measurement>;
export function personal(app: Express) {
  for (const kind of ["settings", "goals"]) {
    app.post("/api/" + kind, async (req, res) => {
      const version = z.uuid().parse(req.body.version);
      const owner = res.locals.session.owner;
      const update =
        kind === "settings"
          ? prefs.parse(req.body.value)
          : goal.parse(req.body.value);
      const expression =
        kind === "settings"
          ? "preferences=$3::jsonb"
          : `goal_versions=goal_versions || jsonb_build_array($3::jsonb || jsonb_build_object('effective',clock_timestamp()))`;
      const result = await db.query(
        `UPDATE accounts SET ${expression}, preference_version=gen_random_uuid(),activity_version=gen_random_uuid() WHERE id=$1 AND preference_version=$2`,
        [owner, version, JSON.stringify(update)],
      );
      if (!result.rowCount)
        return res
          .status(409)
          .json({
            error:
              "Your settings changed in another tab. Reload and try again.",
          });
      res.sendStatus(204);
    });
  }
}
