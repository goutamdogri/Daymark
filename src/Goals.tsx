import { useState, type FormEvent } from "react";
import { Plus, Target, Pencil, Archive, ArchiveRestore } from "lucide-react";
import type { Entry, Snapshot } from "./activity";
import { unique } from "./activity";
import {
  goalDate,
  versionsAt,
  progress,
  fieldName,
  type Goal,
  type Preferences,
} from "./personal";
import { custom, keyOf, type Range } from "./reportEngine";

const fmt = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 2 });
function GoalCard({
  goal,
  entries,
  now,
  at,
  scope,
}: {
  goal: Goal;
  entries: Entry[];
  now: number;
  at: number;
  scope?: Range;
}) {
  const { actual, remaining, ratio, whole, partial } = progress(
    goal,
    entries,
    now,
    at,
    scope,
  );
  const unit = goal.metric || "hours";
  return (
    <div className="goal-card">
      <div className="line">
        <b>{goal.name}</b>
        <span>{ratio >= 1 ? "Reached" : Math.floor(100 * ratio) + "%"}</span>
      </div>
      <small>
        {[
          goal.period === "Custom" ? "Fixed" : goal.period,
          goal.project,
          goal.category,
          goalDate(whole),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      <progress
        aria-label={goal.name}
        max={goal.target}
        value={Math.min(goal.target, actual)}
      />
      <div className="line">
        <span>
          {fmt(actual)} / {fmt(goal.target)} {unit}
        </span>
        <small>
          {fmt(remaining)} {unit} remaining
        </small>
      </div>
      {(partial || (whole.to > now && whole.from < now)) && (
        <small>Partial period · Full target shown</small>
      )}
    </div>
  );
}
export function GoalSummary({
  goals,
  entries,
  now,
  at,
  scope,
}: {
  goals: Goal[];
  entries: Entry[];
  now: number;
  at: number;
  scope?: Range;
}) {
  const active = versionsAt(goals, at).filter(
    (g) =>
      !g.archived &&
      (scope || g.pinned) &&
      (g.period !== "Custom" ||
        (g.start <= keyOf(at) && g.end >= keyOf(scope?.from ?? at))),
  );
  if (!active.length) return null;
  return (
    <section className="card goal-summary">
      <h3>{scope ? "Goals at period end" : "My goals"}</h3>
      {active.map((g) => (
        <GoalCard
          key={g.id}
          goal={g}
          entries={entries}
          now={now}
          at={at}
          scope={scope}
        />
      ))}
    </section>
  );
}
export default function Goals({
  data,
  prefs,
  now,
  save,
}: {
  data: Snapshot;
  prefs: Preferences;
  now: number;
  save: (g: Omit<Goal, "effective">) => Promise<void>;
}) {
  const today = keyOf(now);
  const [date, setDate] = useState("");
  const [draft, setDraft] = useState<Goal | null>();
  const [period, setPeriod] = useState<Goal["period"]>("Week");
  const [kind, setKind] = useState("Time");
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const at = Math.min(now, custom(date || today, date || today).to - 1);
  const items = versionsAt(data.goals, at);
  const metrics = unique([
    ...data.templates,
    ...data.entries.flatMap((e) => e.outcomes.map((o) => o.unit)),
    ...prefs.fields.filter((f) => f.kind !== "Text").map(fieldName),
  ]);
  function edit(g: Goal | null) {
    setDraft(g);
    setPeriod(g?.period ?? "Week");
    setKind(g?.metric ? "Result" : "Time");
    fail("");
    window.scrollTo({ top: 0 });
  }
  async function commit(g: Omit<Goal, "effective">) {
    wait(true);
    fail("");
    try {
      await save(g);
      setDraft(undefined);
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const val = (k: string) => String(f.get(k) ?? "").trim();
    if (period === "Custom" && val("end") < val("start"))
      return fail("Choose an end date on or after the start.");
    void commit({
      id: draft?.id ?? crypto.randomUUID(),
      name: val("name"),
      period,
      metric: kind === "Time" ? "" : val("metric"),
      target: Number(val("target")),
      start: val("start") || today,
      end: val("end") || today,
      category: val("category"),
      project: val("project"),
      pinned: f.has("pinned"),
      archived: false,
    });
  }
  return (
    <div className="personal">
      <div className="line">
        <h2>Goals</h2>
        {draft === undefined && (
          <div className="goal-tools">
            <label>
              <span>Review date</span>
              <input
                type="date"
                max={today}
                value={date || today}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            {date && <button onClick={() => setDate("")}>Back to today</button>}

            <button
              className="primary"
              onClick={() => {
                setDate("");
                edit(null);
              }}
            >
              <Plus size={16} />
              New goal
            </button>
          </div>
        )}
      </div>
      {draft !== undefined ? (
        <form className="card" onSubmit={submit}>
          <h3>{draft ? "Edit goal" : "New goal"}</h3>
          <label>
            Goal name
            <input
              name="name"
              maxLength={80}
              autoFocus
              required
              defaultValue={draft?.name}
              placeholder="Weekly study"
            />
          </label>
          <div className="row">
            <label>
              Track
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option>Time</option>
                <option>Result</option>
              </select>
            </label>
            <label>
              Period
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as Goal["period"])}
              >
                {["Day", "Week", "Month", "Year", "Custom"].map((p, i) => (
                  <option value={p} key={p}>
                    {["Daily", "Weekly", "Monthly", "Yearly", "Fixed dates"][i]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {period === "Custom" && (
            <div className="row">
              <label>
                Start date
                <input
                  required
                  type="date"
                  name="start"
                  defaultValue={draft?.start || today}
                />
              </label>
              <label>
                End date
                <input
                  required
                  type="date"
                  name="end"
                  defaultValue={draft?.end || today}
                />
              </label>
            </div>
          )}
          {kind === "Result" && (
            <label>
              Result name
              <input
                name="metric"
                list="metrics"
                required
                maxLength={160}
                defaultValue={draft?.metric}
                placeholder="Problems solved"
              />
              <datalist id="metrics">
                {metrics.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </datalist>
            </label>
          )}
          <label>
            {kind === "Time" ? "Target hours" : "Target amount"}
            <input
              name="target"
              type="number"
              min="0.001"
              step="any"
              required
              defaultValue={draft?.target}
            />
          </label>
          <div className="row">
            <label>
              Project
              <input
                name="project"
                list="project-list"
                maxLength={80}
                placeholder="All projects"
                defaultValue={draft?.project}
              />
            </label>
            <label>
              Category
              <input
                name="category"
                list="category-list"
                maxLength={80}
                placeholder="All categories"
                defaultValue={draft?.category}
              />
            </label>
          </div>
          <label className="check">
            <input
              type="checkbox"
              name="pinned"
              defaultChecked={draft?.pinned ?? true}
            />
            Show on Today
          </label>
          <small>
            Changes take effect now. Earlier days keep their original targets.
          </small>
          <div className="row">
            <button type="button" onClick={() => setDraft(undefined)}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              Save goal
            </button>
          </div>
        </form>
      ) : (
        <>
          {!items.length && (
            <section className="card empty">
              <Target />
              <h3>No goals for this date</h3>Track time or a measurable result,
              such as 10 problems solved per week.
            </section>
          )}
          {items.map((g) => (
            <section className="card" key={g.id}>
              <GoalCard
                goal={g}
                now={Math.min(now, at + 1)}
                entries={data.entries}
                at={at}
              />
              <div className="line minor">
                <small>
                  {g.archived
                    ? "Archived"
                    : g.pinned
                      ? "Shown on Today"
                      : "Goals only"}{" "}
                  · Effective {keyOf(Date.parse(g.effective))}
                </small>
                {(!date || date === today) && (
                  <div className="actions">
                    {!g.archived && (
                      <button disabled={busy} onClick={() => edit(g)}>
                        <Pencil size={15} />
                        Edit
                      </button>
                    )}
                    <button
                      disabled={busy}
                      onClick={() => commit({ ...g, archived: !g.archived })}
                    >
                      {g.archived ? (
                        <>
                          <ArchiveRestore size={15} />
                          Restore
                        </>
                      ) : (
                        <>
                          <Archive size={15} />
                          Archive
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </section>
          ))}
        </>
      )}
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
