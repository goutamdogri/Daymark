import { calendar, dateOptions, dayIndex, zoned } from "./calendar";
import { SavedReports, filterReport } from "./SavedReports";
import { GoalSummary } from "./Goals";
import type { Save, Saved, Preferences, Goal } from "./personal";
import { useState, useRef, memo, useEffect } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  X,
  ChartColumn,
  Table2,
} from "lucide-react";
import { duration as hhmmss, stamp, unique, type Entry } from "./activity";
import {
  buckets,
  csv,
  custom,
  dayCount,
  formatResults,
  keyOf,
  midnight,
  preset,
  previous,
  report,
  shift,
  type Group,
  type Period,
  type Range,
  type Report,
  type Bucket,
} from "./reportEngine";
import "./reports.css";

const duration = (ms: number) => (ms > 0 && ms < 1000 ? "<1s" : hhmmss(ms));
const periods: Period[] = ["Day", "Week", "Month", "Year", "Custom"];
const date = (time: number) =>
  new Date(time).toLocaleDateString(undefined, {
    ...dateOptions(),
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const short = (time: number) =>
  new Date(time).toLocaleDateString(undefined, {
    ...dateOptions(),
    month: "short",
    day: "numeric",
  });
const hour = (time: number) =>
  new Date(time).toLocaleTimeString([], {
    ...dateOptions(),
    hour12: !calendar.hour24,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const label = (r: Range) =>
  dayCount(r) === 1 ? date(r.from) : date(r.from) + " – " + date(r.to - 1);
const compact = (ms: number) =>
  ms >= 3600000
    ? +(ms / 3600000).toFixed(1) + "h"
    : ms >= 60000
      ? Math.round(ms / 60000) + "m"
      : ms
        ? Math.max(1, Math.round(ms / 1000)) + "s"
        : "0";
const palette = [
  "var(--series-0, #1d6553)",
  "var(--series-1, #e3a454)",
  "var(--series-2, #80b693)",
  "var(--series-3, #896a99)",
  "var(--series-4, #568ca6)",
  "var(--series-5, #b86a58)",
];
const num = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 6 });
function download(rows: Report["rows"], range: Range) {
  const url = URL.createObjectURL(
    new Blob(["\ufeff", csv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    "Daymark-" + keyOf(range.from) + "-to-" + keyOf(range.to - 1) + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function CustomDates({
  value,
  set,
  max,
  prefix,
}: {
  value: string[];
  set: (v: string[]) => void;
  max: string;
  prefix: string;
}) {
  return (
    <div className="rp-dates">
      {["Start", "End"].map((name, i) => (
        <label key={name}>
          {prefix} {name.toLowerCase()}
          <input
            type="date"
            min="0001-01-01"
            max={max}
            value={value[i]}
            onChange={(e) =>
              set(i ? [value[0], e.target.value] : [e.target.value, value[1]])
            }
          />
        </label>
      ))}
    </div>
  );
}
function Metric({
  name,
  value,
  base,
  time = false,
}: {
  name: string;
  value?: number;
  base?: number;
  time?: boolean;
}) {
  const fmt = time ? duration : num;
  const diff = value !== undefined && base !== undefined ? value - base : null;
  return (
    <div className="rp-metric">
      <span>{name}</span>
      <b>{value === undefined ? "Unrecorded" : fmt(value)}</b>
      {base !== undefined && (
        <small>
          vs {fmt(base)}
          {diff !== null && (
            <>
              {" "}
              ·{" "}
              {diff === 0
                ? "No change"
                : (diff > 0 ? "+" : "−") + fmt(Math.abs(diff))}
            </>
          )}
        </small>
      )}
    </div>
  );
}
type Drill = { range: Range; title: string; id?: string; category?: string };
type GraphProps = {
  data: Report;
  period: Period;
  range: Range;
  group: Group;
  metric: string;
  pick: (d: Drill) => void;
  now: number;
};
function Graph({ data, period, range, group, metric, pick, now }: GraphProps) {
  const [table, toggle] = useState(false);
  const series = buckets(data, range, group);
  const value = (b: Bucket) => (metric ? b.results.get(metric) : b.ms);
  const peak = series.reduce((m, b) => Math.max(m, value(b) ?? 0), 0);
  const text = (b: Bucket) =>
    metric ? (value(b) === undefined ? "—" : num(value(b)!)) : compact(b.ms);
  const projects = [...new Set(data.rows.map((r) => r.entry.project))];
  const stacked = !metric && period === "Year";
  const day = period === "Day";
  const month = period === "Month";
  const timeline = data.rows
    .flatMap((r) => r.spans.map((span) => ({ ...span, entry: r.entry })))
    .sort((a, b) => a.from - b.from);
  const heading = day
    ? "Daily timeline"
    : month
      ? "Activity calendar"
      : group === "Month"
        ? "Monthly trend"
        : group === "Week"
          ? "Weekly trend"
          : group === "Year"
            ? "Yearly trend"
            : "Daily trend";
  const select = (b: Bucket) => pick({ range: b.range, title: label(b.range) });
  const caption = (b: Bucket) =>
    group === "Month"
      ? new Date(b.range.from).toLocaleDateString(undefined, {
          ...dateOptions(),
          month: "short",
          ...(period === "Custom" ? { year: "2-digit" } : {}),
        })
      : group === "Year"
        ? String(zoned(b.range.from).year)
        : period === "Week"
          ? new Date(b.range.from).toLocaleDateString(undefined, {
              ...dateOptions(),
              weekday: "short",
            })
          : short(b.range.from);
  const weeks = month ? buckets(data, range, "Week") : [];
  return (
    <section className="card rp-graph">
      <div className="line">
        <h3>{heading}</h3>
        {!day && (
          <button type="button" onClick={() => toggle(!table)}>
            {table ? <ChartColumn size={16} /> : <Table2 size={16} />}
            {table ? "Chart" : "Table"}
          </button>
        )}
      </div>
      {day ? (
        <div className="rp-timeline">
          {timeline.length === 0 && <p>No time recorded on this day.</p>}
          {timeline.map((s, i) => (
            <div key={s.entry.id + s.from}>
              {i > 0 && s.from > timeline[i - 1].to && (
                <small>
                  {s.entry.id === timeline[i - 1].entry.id
                    ? "Paused"
                    : "Untracked gap"}{" "}
                  · {duration(s.from - timeline[i - 1].to)}
                </small>
              )}
              <button
                onClick={() =>
                  pick({ range, id: s.entry.id, title: s.entry.title })
                }
              >
                <span>
                  {hour(s.from)} – {hour(s.to)}
                </span>
                <b>{s.entry.title}</b>
                <time>{duration(s.to - s.from)}</time>
              </button>
            </div>
          ))}
        </div>
      ) : table ? (
        <div className="rp-scroll">
          <table>
            <caption>Active time and results by {group.toLowerCase()}</caption>
            <thead>
              <tr>
                <th>Period</th>
                <th>Active time</th>
                <th>Results</th>
              </tr>
            </thead>
            <tbody>
              {series.map((b) => (
                <tr key={b.range.from}>
                  <td>
                    <button onClick={() => select(b)} disabled={!b.ms}>
                      {label(b.range)}
                    </button>
                  </td>
                  <td>{duration(b.ms)}</td>
                  <td>{formatResults(b.results)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : month ? (
        <div className="rp-calendar">
          {(calendar.sunday
            ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Week"]
            : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Week"]
          ).map((d) => (
            <small key={d}>{d}</small>
          ))}
          {weeks.map((week) => {
            const first = dayIndex(week.range.from);
            return (
              <div className="rp-week" key={week.range.from}>
                {Array.from({ length: 7 }, (_, i) => {
                  const idx =
                    dayCount({ from: range.from, to: week.range.from + 1 }) -
                    1 +
                    i -
                    first;
                  const b = series[idx];
                  if (
                    !b ||
                    b.range.from < week.range.from ||
                    b.range.from >= week.range.to
                  )
                    return <span key={i} />;
                  const heat = peak ? (value(b) ?? 0) / peak : 0;
                  return (
                    <button
                      key={i}
                      disabled={!b.ms}
                      aria-label={label(b.range) + " · " + text(b)}
                      onClick={() => select(b)}
                      style={{
                        background: heat
                          ? "rgba(var(--heat,24,100,79)," +
                            (0.14 + 0.86 * heat) +
                            ")"
                          : undefined,
                        color: heat > 0.55 ? "white" : undefined,
                      }}
                    >
                      {idx + 1}
                      <small>{b.range.from <= now ? text(b) : " "}</small>
                    </button>
                  );
                })}
                <button
                  className="rp-week-total"
                  disabled={!week.ms}
                  onClick={() => select(week)}
                  title={label(week.range)}
                >
                  {text(week)}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rp-scroll">
          <div
            className="rp-bars"
            style={{
              gridTemplateColumns:
                "repeat(" + series.length + ",minmax(54px,1fr))",
            }}
          >
            {series.map((b) => (
              <button
                key={b.range.from}
                disabled={!b.ms}
                aria-label={label(b.range) + " · " + text(b)}
                title={
                  label(b.range) +
                  " · " +
                  duration(b.ms) +
                  " · " +
                  formatResults(b.results)
                }
                onClick={() => select(b)}
              >
                <span>{b.range.from > now ? "" : text(b)}</span>
                <span className="rp-track">
                  <span
                    className="rp-fill"
                    style={{
                      height: peak
                        ? ((value(b) ?? 0) / peak) * 100 + "%"
                        : "0%",
                    }}
                  >
                    {stacked &&
                      projects.map(
                        (p, i) =>
                          b.projects.has(p) && (
                            <i
                              key={p}
                              title={
                                (p || "No project") +
                                " · " +
                                duration(b.projects.get(p)!)
                              }
                              style={{
                                height: (b.projects.get(p)! / b.ms) * 100 + "%",
                                background: palette[i % palette.length],
                              }}
                            />
                          ),
                      )}
                  </span>
                </span>
                <span>{caption(b)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {stacked && !table && (
        <div className="rp-legend">
          {projects.map((p, i) => (
            <span key={p}>
              <i style={{ background: palette[i % palette.length] }} />
              {p || "No project"}
            </span>
          ))}
        </div>
      )}
      {!day && (
        <small>
          {metric && !table ? metric + " · A dash means unrecorded. " : ""}
          Select a period to see its activities.
        </small>
      )}
    </section>
  );
}

function Breakdown({
  data,
  range,
  pick,
}: {
  data: Report;
  range: Range;
  pick: (d: Drill) => void;
}) {
  const categories = new Map<string, number>();
  for (const r of data.rows)
    categories.set(
      r.entry.category,
      (categories.get(r.entry.category) ?? 0) + r.ms,
    );
  return (
    <section className="card rp-breakdown">
      <h3>Time by category</h3>
      {[...categories]
        .sort((a, b) => b[1] - a[1])
        .map(([category, ms]) => (
          <button
            key={category}
            onClick={() =>
              pick({ category, range, title: category || "Uncategorized" })
            }
          >
            <span>{category || "Uncategorized"}</span>
            <span className="rp-meter">
              <i style={{ width: (ms / data.ms) * 100 + "%" }} />
            </span>
            <time>{duration(ms)}</time>
            <small>{Math.round((ms / data.ms) * 100)}%</small>
          </button>
        ))}
    </section>
  );
}

function Reports({
  prefs,
  save,
  initial,
  goals,
  entries,
  now,
  edit,
}: {
  prefs: Preferences;
  save: Save;
  initial?: Saved;
  goals: Goal[];
  entries: Entry[];
  now: number;
  edit: (e: Entry) => void;
}) {
  const today = keyOf(now);
  const [period, periodSet] = useState<Period>("Week"),
    [anchor, move] = useState("");
  const [dates, setDates] = useState([keyOf(shift(now, "Day", -6)), today]);
  const [comparison, compare] = useState("Previous period"),
    [baseline, setBase] = useState([
      keyOf(shift(now, "Day", -13)),
      keyOf(shift(now, "Day", -7)),
    ]);
  const [group, groupBy] = useState<Group>("Day"),
    [metric, setMetric] = useState("");
  const [filters, filter] = useState({
    project: "",
    category: "",
    tag: "",
    search: "",
  });
  const [hiddenMetrics, hide] = useState<string[]>([]);
  const visible = (name: string) => !hiddenMetrics.includes(name);
  const [selected, drill] = useState<Drill>();
  useEffect(() => {
    drill(undefined);
  }, [today]);
  const returnFocus = useRef<HTMLElement | null>(null);
  const details = useRef<HTMLElement>(null);
  function pick(d: Drill) {
    returnFocus.current = document.activeElement as HTMLElement;
    drill(d);
    requestAnimationFrame(() => details.current?.focus());
  }
  function loadSaved(r: Saved) {
    hide(r.hiddenMetrics);
    periodSet(r.period);
    move(r.anchor);
    setDates(r.dates);
    compare(r.comparison);
    setBase(r.baseline);
    groupBy(r.group);
    setMetric(r.metric);
    filter(r.filters);
    drill(undefined);
  }
  useEffect(() => {
    if (initial) loadSaved(initial);
  }, [initial]);
  const reset = () => drill(undefined);
  const range =
    period === "Custom"
      ? custom(dates[0], dates[1])
      : preset(period, midnight(anchor || today));
  const valid = (r: Range) =>
    r.from < r.to &&
    r.to <= shift(midnight(today), "Day", 1) &&
    r.from >= midnight("0001-01-01");
  const prior =
    comparison === "Custom dates"
      ? custom(baseline[0], baseline[1])
      : range.from < range.to
        ? previous(period, range, now)
        : range;
  const comparing = comparison !== "Off";
  const ok =
    (period !== "Custom" || valid(range)) &&
    (!comparing || comparison !== "Custom dates" || valid(prior));
  const source = filterReport(entries, filters);
  const current = report(ok ? source : [], range, now);
  const before = ok && comparing ? report(source, prior, now) : undefined;
  const units = unique([
    ...current.results.keys(),
    ...(before?.results.keys() ?? []),
  ]);
  const effective =
    period === "Custom" ? group : period === "Year" ? "Month" : "Day";
  const selectedRange = selected?.range ?? range;
  const subset = selected
    ? report(
        source.filter(
          (e) =>
            (selected.category === undefined ||
              e.category === selected.category) &&
            (!selected.id || selected.id === e.id),
        ),
        selectedRange,
        now,
      )
    : current;
  const partial = range.to > now;
  const limit =
    ok &&
    period === "Custom" &&
    dayCount(range) >
      { Day: 730, Week: 3650, Month: 36500, Year: 365000 }[effective];
  return (
    <div className="reports">
      <div className="line rp-heading">
        <h2>Reports</h2>
        <button
          className="primary"
          disabled={!ok || !subset.rows.length}
          onClick={() => download(subset.rows, selectedRange)}
        >
          <Download size={16} />
          Export CSV
        </button>
      </div>
      <section className="card rp-controls">
        <div className="rp-periods">
          {periods.map((p) => (
            <button
              key={p}
              aria-pressed={p === period}
              onClick={() => {
                periodSet(p);
                reset();
                move("");
                setMetric("");
              }}
            >
              {p}
            </button>
          ))}
        </div>
        {period !== "Custom" ? (
          <div className="rp-navigation">
            <button
              aria-label="Previous period"
              onClick={() => {
                move(keyOf(shift(range.from, period, -1)));
                reset();
              }}
            >
              <ChevronLeft />
            </button>
            <b>{label(range)}</b>
            <button
              aria-label="Next period"
              disabled={partial}
              onClick={() => {
                move(keyOf(shift(range.from, period, 1)));
                reset();
              }}
            >
              <ChevronRight />
            </button>
            {!partial && (
              <button
                onClick={() => {
                  move("");
                  reset();
                }}
              >
                Current {period.toLowerCase()}
              </button>
            )}
          </div>
        ) : (
          <CustomDates
            prefix="Report"
            value={dates}
            set={(d) => {
              setDates(d);
              reset();
            }}
            max={today}
          />
        )}
        <div className="rp-filter">
          {(["project", "category", "tag"] as const).map((k) => (
            <label key={k}>
              {k}
              <select
                aria-label={"Report " + k}
                value={filters[k]}
                onChange={(e) => {
                  filter({ ...filters, [k]: e.target.value });
                  reset();
                }}
              >
                <option value="">
                  All {k === "category" ? "categories" : k + "s"}
                </option>
                {unique(
                  entries.flatMap((e) => (k === "tag" ? e.tags : [e[k]])),
                ).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Compare with
            <select
              value={comparison}
              onChange={(e) => {
                compare(e.target.value);
                reset();
              }}
            >
              {["Previous period", "Custom dates", "Off"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        {comparison === "Custom dates" && (
          <CustomDates
            prefix="Comparison"
            value={baseline}
            set={(d) => {
              setBase(d);
              reset();
            }}
            max={today}
          />
        )}
        <div className="rp-search">
          <input
            type="search"
            placeholder="Search titles and notes"
            aria-label="Search report"
            value={filters.search}
            onChange={(e) => {
              filter({ ...filters, search: e.target.value });
              reset();
            }}
          />
          <button
            onClick={() => {
              filter({ project: "", category: "", tag: "", search: "" });
              reset();
            }}
          >
            Clear filters
          </button>
        </div>
        <details className="metric-options">
          <summary>Visible metrics</summary>
          <div className="actions">
            {[
              "Active time",
              "Sessions",
              "Active days",
              "Daily average",
              "Results",
              "Goals",
            ].map((name) => (
              <label className="check" key={name}>
                <input
                  type="checkbox"
                  checked={visible(name)}
                  onChange={() =>
                    hide(
                      visible(name)
                        ? [...hiddenMetrics, name]
                        : hiddenMetrics.filter((k) => k !== name),
                    )
                  }
                />
                {name}
              </label>
            ))}
          </div>
        </details>
      </section>
      <SavedReports
        prefs={prefs}
        save={save}
        current={{
          hiddenMetrics,
          period,
          anchor,
          dates,
          group,
          metric,
          comparison: comparison as Saved["comparison"],
          baseline,
          filters,
        }}
        load={loadSaved}
        valid={ok}
      />
      {!ok ? (
        <div role="alert">
          Choose valid dates in order, ending today or earlier.
        </div>
      ) : (
        <>
          <div className="rp-dates-note">
            {partial
              ? label({ from: range.from, to: Math.max(range.from + 1, now) }) +
                " through " +
                hour(now)
              : label(range)}
            {before && (
              <>
                <br />
                Compared with{" "}
                {label({
                  from: prior.from,
                  to: Math.max(prior.from + 1, Math.min(prior.to, now)),
                })}
                {prior.to > now
                  ? " through " + hour(now)
                  : comparison === "Previous period" &&
                      period !== "Custom" &&
                      partial
                    ? " through " + hour(prior.to)
                    : ""}
              </>
            )}{" "}
            ·{" "}
            {calendar.zone || Intl.DateTimeFormat().resolvedOptions().timeZone}
          </div>
          {visible("Goals") && (
            <GoalSummary
              goals={goals}
              entries={source}
              scope={range}
              now={now}
              at={Math.min(now, range.to - 1)}
            />
          )}
          <section className="rp-metrics">
            {visible("Active time") && (
              <Metric
                name="Active time"
                value={current.ms}
                base={before?.ms}
                time
              />
            )}
            {visible("Sessions") && (
              <Metric
                name="Sessions"
                value={current.rows.length}
                base={before?.rows.length}
              />
            )}
            {visible("Active days") && (
              <Metric
                name="Active days"
                value={current.days.size}
                base={before?.days.size}
              />
            )}
            {visible("Daily average") && (
              <Metric
                name="Daily average"
                value={current.average}
                base={before?.average}
                time
              />
            )}
          </section>
          {visible("Daily average") && (
            <small className="rp-average">
              Daily average includes all {current.count} elapsed{" "}
              {current.count === 1 ? "day" : "days"}, including days without
              activity.
            </small>
          )}
          {visible("Results") && (
            <section className="card rp-outcomes">
              <div className="line">
                <h3>Results</h3>
                {before && units.length > 0 && (
                  <small>Missing results are unrecorded.</small>
                )}
              </div>
              {!units.length && <small>Unrecorded</small>}
              <div className="rp-units">
                {units.map((u) => (
                  <Metric
                    key={u}
                    name={u}
                    value={current.results.get(u)}
                    base={before?.results.get(u)}
                  />
                ))}
              </div>
            </section>
          )}
          <div className="rp-display">
            {period !== "Day" && (
              <label>
                Chart metric
                <select
                  value={metric}
                  onChange={(e) => setMetric(e.target.value)}
                >
                  <option value="">Active time</option>
                  {unique([...current.results.keys(), metric]).map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
            )}
            {period === "Custom" && (
              <label>
                Group by
                <select
                  value={group}
                  onChange={(e) => {
                    groupBy(e.target.value as Group);
                    reset();
                  }}
                >
                  {periods.slice(0, 4).map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {limit ? (
            <aside>Choose a larger grouping for this date range.</aside>
          ) : (
            <Graph
              data={current}
              period={period}
              range={range}
              group={effective}
              metric={metric}
              now={now}
              pick={pick}
            />
          )}
          {!!current.ms && (
            <Breakdown data={current} range={range} pick={pick} />
          )}
          <section
            tabIndex={-1}
            aria-label="Activity details"
            ref={details}
            className="card rp-details"
          >
            <div className="line">
              <h3>Activities · {subset.rows.length}</h3>
              {selected && (
                <button
                  onClick={() => {
                    reset();
                    returnFocus.current?.focus();
                  }}
                >
                  Clear selection <X size={16} />
                </button>
              )}
            </div>
            {selected && (
              <aside>
                {selected.title} · {duration(subset.ms)} ·{" "}
                {formatResults(subset.results)}
              </aside>
            )}
            {!subset.rows.length ? (
              <p>No activities match this period and filters.</p>
            ) : (
              <>
                <small>
                  CSV includes only these activities and the time inside the
                  selected range.
                </small>
                <div className="rp-scroll">
                  <table>
                    <caption>Activity details</caption>
                    <thead>
                      <tr>
                        <th>Activity</th>
                        <th>Active time</th>
                        <th>Results</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subset.rows.map(({ entry: e, ms, results, spans }) => (
                        <tr key={e.id}>
                          <td>
                            <b>{e.title}</b>
                            <small>
                              {stamp(new Date(spans[0].from).toISOString())}
                            </small>
                            <small>
                              {[
                                e.project,
                                e.category,
                                ...e.tags.map((t) => "#" + t),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            {e.notes && <small>{e.notes}</small>}
                          </td>
                          <td>{duration(ms)}</td>
                          <td>{formatResults(results)}</td>
                          <td>
                            {e.state === "finished" ? (
                              <button
                                aria-label={"Edit " + e.title}
                                onClick={() => edit(e)}
                              >
                                <Pencil size={16} />
                                Edit
                              </button>
                            ) : (
                              e.state
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
export default memo(Reports);
