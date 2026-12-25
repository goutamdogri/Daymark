import type { Field, Preferences, Goal } from "../server/personal";
import type { Entry } from "./activity";
import { custom, keyOf, preset, report, type Range } from "./reportEngine";
export type { Field, Preferences, Goal };
export type Save = (update: Partial<Preferences>) => Promise<void>;
export type Saved = Preferences["reports"][number];
export const cards = ["Time tracked", "Results", "Goals"];
export const defaults: Preferences = {
  zone: "",
  sunday: false,
  hour24: false,
  theme: "Light",
  labels: [],
  fields: [],
  templates: [],
  reports: [],
  cards,
  hidden: [],
};
export function layout(p: Preferences) {
  const available = [...cards, ...p.reports.map((r) => r.id)];
  return [...new Set([...p.cards, ...available])].filter((c) =>
    available.includes(c),
  );
}
export function versionsAt(goals: Goal[], at: number) {
  const latest = new Map<string, Goal>();
  for (const g of goals) if (Date.parse(g.effective) <= at) latest.set(g.id, g);
  return [...latest.values()];
}
export function progress(
  g: Goal,
  entries: Entry[],
  now: number,
  at: number,
  scope?: Range,
) {
  const whole =
    g.period === "Custom" ? custom(g.start, g.end) : preset(g.period, at);
  const range = scope
    ? {
        from: Math.max(whole.from, scope.from),
        to: Math.min(whole.to, scope.to),
      }
    : whole;
  const matching = entries.filter(
    (e) =>
      (!g.project || g.project === e.project) &&
      (!g.category || g.category === e.category),
  );
  const data = report(matching, range, now);
  const actual = g.metric
    ? (data.results.get(g.metric) ?? 0)
    : data.ms / 3600000;
  return {
    actual,
    remaining: Math.max(0, g.target - actual),
    ratio: actual / g.target,
    whole,
    partial: range.from !== whole.from || range.to !== whole.to,
  };
}
export { fieldName } from "./reportEngine";
export const goalDate = (range: Range) =>
  keyOf(range.from) + " – " + keyOf(range.to - 1);
