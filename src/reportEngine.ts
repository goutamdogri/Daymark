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
export const midnight = (key: string) => +new Date(key + "T00:00");
export const keyOf = (time: number) => dateKey(new Date(time));

// Calendar arithmetic uses local midnights, including 23- and 25-hour days.
export function floor(time: number, group: Group) {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  if (group === "Week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (group === "Month") d.setDate(1);
  if (group === "Year") d.setMonth(0, 1);
  return +d;
}
export function shift(time: number, group: Group, n: number) {
  const d = new Date(time);
  if (group === "Year") d.setFullYear(d.getFullYear() + n);
  else if (group === "Month") d.setMonth(d.getMonth() + n);
  else d.setDate(d.getDate() + n * (group === "Week" ? 7 : 1));
  return +d;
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
  const current = new Date(now);
  const aligned = new Date(from);
  if (period === "Year") aligned.setMonth(current.getMonth());
  if (period === "Year" || period === "Month") {
    const max = new Date(
      aligned.getFullYear(),
      aligned.getMonth() + 1,
      0,
    ).getDate();
    aligned.setDate(Math.min(max, current.getDate()));
  } else if (period === "Week")
    aligned.setDate(aligned.getDate() + ((current.getDay() + 6) % 7));
  aligned.setHours(
    current.getHours(),
    current.getMinutes(),
    current.getSeconds(),
    current.getMilliseconds(),
  );
  return { from, to: Math.min(range.from, +aligned) };
}

function add(map: Map<string, number>, name: string, value: number) {
  map.set(name, (map.get(name) ?? 0) + value);
}

// An outcome belongs to the final active instant, even for an exact midnight stop.
export function report(entries: Entry[], range: Range, now: number) {
  const from = range.from,
    to = Math.min(now, range.to);
  const rows: Row[] = [],
    results = new Map<string, number>(),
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
    const values = new Map<string, number>();
    if (
      entry.end_at &&
      Date.parse(entry.end_at) <= to &&
      Date.parse(entry.end_at) > from
    ) {
      for (const o of entry.outcomes) {
        add(values, o.unit, o.value);
        add(results, o.unit, o.value);
      }
    }
    rows.push({ entry, spans, ms: total, results: values });
    ms += total;
  }
  const count = to > from ? dayCount({ from, to }) : 0;
  return { rows, results, days, ms, count, average: count ? ms / count : 0 };
}
export type Report = ReturnType<typeof report>;
export function buckets(data: Report, range: Range, group: Group) {
  const index = new Map<
    number,
    {
      range: Range;
      ms: number;
      results: Map<string, number>;
      projects: Map<string, number>;
    }
  >();
  for (let at = floor(range.from, group); at < range.to;) {
    const next = shift(at, group, 1);
    index.set(at, {
      range: { from: Math.max(at, range.from), to: Math.min(next, range.to) },
      ms: 0,
      results: new Map(),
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
      row.results.forEach((v, k) => add(bucket.results, k, v));
    }
  }
  return [...index.values()];
}
export type Bucket = ReturnType<typeof buckets>[number];
export const formatResults = (results: Map<string, number>) =>
  Array.from(results, ([k, v]) => v.toLocaleString() + " " + k).join(" · ") ||
  "Unrecorded";
export function csv(rows: Row[]) {
  const units = [...new Set(rows.flatMap((r) => [...r.results.keys()]))];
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
