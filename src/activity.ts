import type { Preferences, Goal, Measurement } from "../server/personal";
import { calendar, dateOptions, zoned } from "./calendar";
export type Span = { start_at: string; end_at: string | null };
export type Entry = {
  id: string;
  revision: string;
  measurements?: Measurement[];
  title: string;
  notes: string;
  project: string;
  category: string;
  tags: string[];
  start_at: string;
  end_at: string | null;
  state: "running" | "paused" | "finished";
  outcomes: { unit: string; value: number }[];
  intervals: Span[];
};
export type Snapshot = {
  snapshot: string;
  preferences: Partial<Preferences>;
  settings_version: string;
  goals: Goal[];
  version: string;
  entries: Entry[];
  archived: string[];
  templates: string[];
  now: string;
};
export const local = (d: Date) =>
  zoned(+d).toFormat("yyyy-MM-dd'T'HH:mm:ss.SSS");
export const dateKey = (d: Date) => zoned(+d).toISODate() ?? "";
export const clock = (s: string) =>
  new Date(s).toLocaleTimeString([], {
    ...dateOptions(),
    hour12: !calendar.hour24,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
export const stamp = (s: string) =>
  new Date(s).toLocaleDateString(undefined, {
    ...dateOptions(),
    day: "numeric",
    month: "short",
    year: "numeric",
  }) +
  " · " +
  clock(s);
export function elapsed(
  e: Entry,
  now: number,
  from = -Infinity,
  to = Infinity,
) {
  return e.intervals.reduce(
    (sum, r) =>
      sum +
      Math.max(
        0,
        Math.min(to, r.end_at ? Date.parse(r.end_at) : now) -
          Math.max(from, Date.parse(r.start_at)),
      ),
    0,
  );
}
export function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export const unique = (items: string[]) =>
  [...new Set(items.filter(Boolean))].sort();
