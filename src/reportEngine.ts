import type { Field } from "../server/personal";
import { zoned, parseLocal, dayIndex } from "./calendar";
import { dateKey, duration, type Entry } from "./activity";

export type Period = "Day" | "Week" | "Month" | "Year" | "Custom";
export type Group = "Day" | "Week" | "Month" | "Year";
export type Range = { from: number; to: number };
export type Row = {
  entry: Entry;
  spans: Range[];
  ms: number;
  results: Map<string, number>;
};
export const midnight = (key: string) => parseLocal(key + "T00:00");
export const keyOf = (time: number) => dateKey(new Date(time));

// Calendar arithmetic uses local midnights, including 23- and 25-hour days.
export function floor(time: number, group: Group) {
  const d = zoned(time);
  if (group === "Week")
    return d
      .startOf("day")
      .minus({ days: dayIndex(time) })
      .toMillis();
  return d
    .startOf(group === "Year" ? "year" : group === "Month" ? "month" : "day")
    .toMillis();
}
export function shift(time: number, group: Group, n: number) {
  return zoned(time)
    .plus({ [group.toLowerCase()]: n })
    .toMillis();
}
export function dayCount({ from, to }: Range) {
  const serial = (t: number) => Date.parse(keyOf(t) + "T00:00Z") / 86400000;
  return serial(to - 1) - serial(from) + 1;
}
export function preset(period: Group, anchor: number): Range {
  const from = floor(anchor, period);
  return { from, to: shift(from, period, 1) };
}
export function custom(start: string, end: string): Range {
  return { from: midnight(start), to: shift(midnight(end), "Day", 1) };
}
export function previous(period: Period, range: Range, now: number): Range {
  if (period === "Custom")
    return { from: shift(range.from, "Day", -dayCount(range)), to: range.from };
  const from = shift(range.from, period, -1);
  if (now >= range.to) return { from, to: range.from };
  return { from, to: Math.min(range.from, shift(now, period, -1)) };
}

function add(map: Map<string, number>, name: string, value: number) {
  map.set(name, (map.get(name) ?? 0) + value);
}

export const fieldName = (f: Field) =>
  f.name +
  (f.unit ? " (" + f.unit + ")" : "") +
  (f.kind === "Rating" ? " · avg / 5" : "");

export function aggregate(entries: Entry[]) {
  const totals = new Map<string, number>(),
    counts = new Map<string, number>();
  for (const e of entries) {
    for (const o of e.outcomes) add(totals, o.unit, o.value);
    for (const m of e.measurements ?? []) {
      if (typeof m.value !== "number") continue;
      const key = fieldName(m);
      add(totals, key, m.value);
      if (m.kind === "Rating") add(counts, key, 1);
    }
  }
  counts.forEach((n, k) => totals.set(k, totals.get(k)! / n));
  return totals;
}
// An outcome belongs to the final active instant, even for an exact midnight stop.
export function report(entries: Entry[], range: Range, now: number) {
  const from = range.from,
    to = Math.min(now, range.to);
  const rows: Row[] = [],
    completed: Entry[] = [],
    days = new Map<number, number>();
  let ms = 0;
  for (const entry of entries) {
    const spans: Range[] = [];
    let total = 0;
    for (const interval of entry.intervals) {
      const a = Math.max(from, Date.parse(interval.start_at));
      const b = Math.min(
        to,
        interval.end_at ? Date.parse(interval.end_at) : now,
      );
      if (b <= a) continue;
      spans.push({ from: a, to: b });
      total += b - a;
      for (let day = floor(a, "Day"); day < b;) {
        const next = shift(day, "Day", 1);
        days.set(
          day,
          (days.get(day) ?? 0) + Math.min(b, next) - Math.max(a, day),
        );
        day = next;
      }
    }
    if (!total) continue;
    let values = new Map<string, number>();
    if (
      entry.end_at &&
      Date.parse(entry.end_at) <= to &&
      Date.parse(entry.end_at) > from
    ) {
      completed.push(entry);
      values = aggregate([entry]);
    }
    rows.push({ entry, spans, ms: total, results: values });
    ms += total;
  }
  const count = to > from ? dayCount({ from, to }) : 0;
  return {
    rows,
    results: aggregate(completed),
    days,
    ms,
    count,
    average: count ? ms / count : 0,
  };
}
export type Report = ReturnType<typeof report>;
export function buckets(data: Report, range: Range, group: Group) {
  const index = new Map<
    number,
    {
      range: Range;
      ms: number;
      results: Map<string, number>;
      completed: Entry[];
      projects: Map<string, number>;
    }
  >();
  for (let at = floor(range.from, group); at < range.to;) {
    const next = shift(at, group, 1);
    index.set(at, {
      range: { from: Math.max(at, range.from), to: Math.min(next, range.to) },
      ms: 0,
      results: new Map(),
      completed: [],
      projects: new Map(),
    });
    at = next;
  }
  for (const row of data.rows) {
    for (const span of row.spans) {
      for (let at = floor(span.from, group); at < span.to;) {
        const bucket = index.get(at)!;
        const part =
          Math.min(span.to, bucket.range.to) -
          Math.max(span.from, bucket.range.from);
        bucket.ms += part;
        add(bucket.projects, row.entry.project, part);
        at = bucket.range.to;
      }
    }
    if (row.results.size) {
      const bucket = index.get(
        floor(Date.parse(row.entry.end_at!) - 1, group),
      )!;
      bucket.completed.push(row.entry);
    }
  }
  return [...index.values()].map(({ completed, ...bucket }) => ({
    ...bucket,
    results: aggregate(completed),
  }));
}
export type Bucket = ReturnType<typeof buckets>[number];
export const formatResults = (results: Map<string, number>) =>
  Array.from(results, ([k, v]) => v.toLocaleString() + " " + k).join(" · ") ||
  "Unrecorded";
export function csv(rows: Row[]) {
  const units = [...new Set(rows.flatMap((r) => [...r.results.keys()]))];
  const texts = [
    ...new Set(
      rows.flatMap((r) =>
        (r.entry.measurements ?? [])
          .filter((m) => m.kind === "Text")
          .map(fieldName),
      ),
    ),
  ];
  const values = [
    [
      "Activity",
      "Project",
      "Category",
      "Tags",
      "Notes",
      "State",
      "Active intervals (UTC)",
      "Active milliseconds",
      "Duration (HH:MM:SS)",
      ...texts.map((t) => "Text: " + t),
      ...units.map((u) => "Result: " + u),
    ],
    ...rows.map(({ entry: e, spans, ms, results }) => [
      e.title,
      e.project,
      e.category,
      e.tags.join(", "),
      e.notes,
      e.state,
      spans
        .map(
          (s) =>
            new Date(s.from).toISOString() +
            " / " +
            new Date(s.to).toISOString(),
        )
        .join(" | "),
      ms,
      duration(ms),
      ...texts.map(
        (t) =>
          e.measurements?.find((m) => m.kind === "Text" && fieldName(m) === t)
            ?.value ?? "",
      ),
      ...units.map((u) => results.get(u) ?? ""),
    ]),
  ];
  return values
    .map((row) =>
      row
        .map((value) => {
          const s = String(value);
          const safe = /^\s*[=+@-]|^[\t\r\n]/.test(s) ? "'" + s : s;
          return '"' + safe.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
}
