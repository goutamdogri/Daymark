import assert from "node:assert/strict";
import test from "node:test";
import {
  buckets,
  custom,
  csv,
  dayCount,
  previous,
  preset,
  report,
  shift,
} from "../src/reportEngine.ts";
import type { Entry } from "../src/activity.ts";

process.env.TZ = "America/New_York";
function entry(...parts: string[][]): Entry {
  const intervals = parts.map(([start_at, end_at]) => ({
    start_at,
    end_at: end_at || null,
  }));
  return {
    id: "a",
    title: "=SUM(1,2)",
    notes: 'two "quotes"\nnext',
    project: "Work",
    category: "",
    tags: ["one", "two"],
    state: "finished",
    revision: "a",
    start_at: intervals[0].start_at,
    end_at: intervals.at(-1)!.end_at,
    intervals,
    outcomes: [
      { unit: "pages", value: 0 },
      { unit: "tasks", value: 3 },
    ],
  };
}
const now = +new Date("2026-12-24T13:12");
const minute = 60000;
test("leap day, split sessions, empty dates and outcomes reconcile across groups", () => {
  const e = entry(
    ["2024-02-28T23:40", "2024-02-29T00:20"],
    ["2024-02-29T01:00", "2024-02-29T01:10"],
  );
  const range = custom("2024-02-28", "2024-03-01");
  const all = report([e], range, now);
  assert.equal(all.ms, 50 * minute);
  assert.equal(all.rows.length, 1);
  assert.equal(all.days.size, 2);
  assert.equal(all.average, (50 * minute) / 3);
  assert.equal(all.results.get("pages"), 0);
  assert.equal(
    report([e], custom("2024-02-28", "2024-02-28"), now).results.size,
    0,
  );
  const daily = buckets(all, range, "Day");
  assert.deepEqual(
    daily.map((d) => d.ms),
    [20 * minute, 30 * minute, 0],
  );
  for (const group of ["Day", "Week", "Month", "Year"] as const) {
    const series = buckets(all, range, group);
    assert.equal(
      series.reduce((sum, b) => sum + b.ms, 0),
      all.ms,
    );
    assert.equal(
      series.reduce((sum, b) => sum + (b.results.get("tasks") ?? 0), 0),
      3,
    );
  }
  const corrected = entry(["2024-02-29T23:40", "2024-03-01T00:00"]);
  assert.equal(
    report([corrected], custom("2024-02-29", "2024-02-29"), now).results.get(
      "tasks",
    ),
    3,
  );
  assert.equal(
    report([corrected], custom("2024-03-01", "2024-03-01"), now).rows.length,
    0,
  );
});
test("spring and autumn day boundaries follow local time", () => {
  for (const [date, hours] of [
    ["2024-03-10", 23],
    ["2024-11-03", 25],
  ] as const) {
    const day = custom(date, date);
    assert.equal(dayCount(day), 1);
    assert.equal(day.to - day.from, hours * 3600000);
    const e = entry([
      new Date(day.from).toISOString(),
      new Date(day.to).toISOString(),
    ]);
    assert.equal(report([e], day, now).ms, hours * 3600000);
  }
});
test("comparisons use matched wall time, calendar periods and inclusive custom dates", () => {
  const today = +new Date("2024-03-13T14:32");
  const week = preset("Week", today);
  assert.equal(previous("Week", week, today).to, +new Date("2024-03-06T14:32"));
  const month = preset("Month", today);
  assert.deepEqual(
    previous("Month", month, now),
    custom("2024-02-01", "2024-02-29"),
  );
  const customRange = custom("2024-03-09", "2024-03-11");
  assert.deepEqual(
    previous("Custom", customRange, now),
    custom("2024-03-06", "2024-03-08"),
  );
  assert.equal(shift(week.from, "Week", 1), week.to);
  assert.equal(report([], month, now).average, 0);
});
test("running sessions share a cutoff and CSV is scoped and escaped", () => {
  const range = custom("2026-12-24", "2026-12-24");
  const e = entry(
    ["2026-12-23T23:30", "2026-12-24T00:15"],
    ["2026-12-24T13:00"],
  );
  const result = report([e], range, now);
  assert.equal(result.ms, 27 * minute);
  assert.equal(result.results.size, 0);
  const output = csv(result.rows);
  assert.ok(output.includes("'=SUM(1,2)"));
  assert.ok(output.includes('two ""quotes""'));
  assert.ok(output.includes("00:27:00"));
  assert.ok(!output.includes("2026-12-23"));
});

import { configureCalendar } from "../src/calendar.ts";
import { progress, versionsAt, type Goal } from "../src/personal.ts";
test("weekly study targets preserve earlier versions and scoped partial periods", () => {
  const g: Goal = {
    id: "a",
    name: "Study",
    project: "Work",
    category: "",
    start: "2026-12-21",
    end: "2026-12-31",
    period: "Week",
    metric: "tasks",
    target: 10,
    effective: "2026-12-21T00:00Z",
    pinned: true,
    archived: false,
  };
  const next = { ...g, target: 15, effective: "2026-12-25T00:00Z" };
  assert.deepEqual(versionsAt([g, next], now), [g]);
  assert.deepEqual(versionsAt([g, next], Date.parse(next.effective)), [next]);
  const e = entry(["2026-12-21T09:00", "2026-12-21T10:15"]);
  const rows = [e, { ...e, project: "Other" }];
  const p = progress(g, rows, now, now, custom("2026-12-21", "2026-12-21"));
  assert.equal(p.partial, true);
  assert.equal(p.remaining, 7);
  assert.equal(
    progress({ ...g, metric: "", target: 5 }, rows, now, now).actual,
    1.25,
  );
});
test("ratings are averaged per bucket, counts sum, text is exported", () => {
  const rows = [3, 4, 5].map((value, i) => {
    const e = entry([
      "2026-12-2" + (i === 2 ? 2 : 1) + "T09:00",
      "2026-12-2" + (i === 2 ? 2 : 1) + "T09:45",
    ]);
    e.measurements = [
      { id: "1", kind: "Rating", name: "Focus", value, unit: "" },
      { id: "2", kind: "Count", name: "Read", unit: "pages", value },
      { id: "3", kind: "Text", name: "Review", unit: "", value: "Excellent" },
    ];
    return e;
  });
  const r = preset("Week", now),
    data = report(rows, r, now);
  assert.equal(data.results.get("Focus · avg / 5"), 4);
  assert.equal(data.results.get("Read (pages)"), 12);
  assert.equal(buckets(data, r, "Day")[0].results.get("Focus · avg / 5"), 3.5);
  assert.match(csv(data.rows), /Excellent/);
});
test("configured zone and week start set report boundaries", () => {
  configureCalendar({ zone: "Asia/Kolkata", sunday: true, hour24: true });
  try {
    assert.equal(
      new Date(preset("Week", now).from).toISOString(),
      "2026-12-19T18:30:00.000Z",
    );
  } finally {
    configureCalendar({ zone: "", sunday: false, hour24: false });
  }
});
