import Goals, { GoalSummary } from "./Goals";
import Customize from "./Customize";
import { defaults, layout, fieldName, type Saved, type Save } from "./personal";
import { PinnedReport } from "./SavedReports";
import { custom, aggregate } from "./reportEngine";
import { configureCalendar, dateOptions } from "./calendar";
import { SlidersHorizontal } from "lucide-react";
import Reports from "./Reports";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import {
  Clock3,
  Target,
  Plus,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Square,
  ArrowRightLeft,
  Pencil,
  Copy,
  Trash2,
  History,
  ChartColumn,
  CalendarDays,
  Timer,
  Archive,
  ArchiveRestore,
} from "lucide-react";
import { api, type Session } from "./api";
import AccountMenu from "./AccountMenu";
import Editor, { type Draft } from "./Editor";
import {
  dateKey,
  clock,
  stamp,
  elapsed,
  duration,
  unique,
  type Entry,
  type Snapshot,
} from "./activity";
import "./tracker.css";
import "./personal.css";

type RefEntry = Pick<Entry, "id" | "revision">;
export default function Today({
  user,
  brand,
}: {
  user: Session;
  brand: ReactNode;
}) {
  const [panel, panelSet] = useState<"Goals" | "Customize" | null>(null);
  const [saved, setSaved] = useState<Saved>();
  const [reports, showReports] = useState(false);
  const [data, set] = useState<Snapshot>();
  const [now, tick] = useState(Date.now);
  const [selected, select] = useState(""),
    [history, browse] = useState(false);
  const [title, write] = useState(""),
    [switching, switchMode] = useState(false);
  const [draft, edit] = useState<Draft>();
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const [undo, remember] = useState<RefEntry>();
  const [finished, review] = useState<string>();
  const [search, find] = useState(""),
    [project, choose] = useState(""),
    [category, categorize] = useState(""),
    [tag, tagged] = useState("");
  const [loadError, setLoadError] = useState("");
  const known = useRef("");
  const offset = useRef(0),
    sequence = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  const load = useCallback(async () => {
    const n = ++sequence.current;
    try {
      const snapshot: Snapshot = await api(
        known.current ? "history?known=" + known.current : "history",
      );
      if (n !== sequence.current) return;
      setLoadError("");
      if (!snapshot) return;
      known.current = snapshot.snapshot;
      offset.current = Date.parse(snapshot.now) - Date.now();
      tick(Date.now() + offset.current);
      configureCalendar({ ...defaults, ...snapshot.preferences });
      set(snapshot);
    } catch (e: any) {
      if (n === sequence.current) setLoadError(e.message);
    }
  }, []);
  useEffect(() => {
    const bus = new BroadcastChannel("activity-" + user.owner);
    channel.current = bus;
    bus.onmessage = load;
    void load();
    const sync = setInterval(() => {
      if (!document.hidden) void load();
    }, 30000);
    const pulse = setInterval(() => tick(Date.now() + offset.current), 1000);
    window.addEventListener("focus", load);
    window.addEventListener("online", load);
    return () => {
      bus.close();
      clearInterval(sync);
      clearInterval(pulse);
      window.removeEventListener("focus", load);
      window.removeEventListener("online", load);
      sequence.current++;
    };
  }, [user.owner, load]);
  const prefs = useMemo(
    () => ({ ...defaults, ...data?.preferences }),
    [data?.preferences],
  );
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      document.documentElement.dataset.theme =
        prefs.theme === "System"
          ? query.matches
            ? "Dark"
            : "Light"
          : prefs.theme;
    }
    apply();
    query.addEventListener("change", apply);
    return () => {
      query.removeEventListener("change", apply);
      delete document.documentElement.dataset.theme;
    };
  }, [prefs.theme]);
  const labels = (kind: string) =>
    prefs.labels.filter((l) => l.kind === kind).map((l) => l.name);
  const entries = data?.entries ?? [];
  const timer = entries.find((e) => e.state !== "finished");
  useEffect(() => {
    switchMode(false);
    write("");
  }, [timer?.id]);
  const today = dateKey(new Date(now)),
    day = selected || today;
  const range = custom(day, day),
    start = new Date(range.from),
    end = new Date(range.to);
  const active = (e: Entry) =>
    history ? elapsed(e, now) : elapsed(e, now, +start, +end);
  const matches = reports
    ? []
    : entries.filter((e) =>
        history
          ? e.state === "finished" &&
            (!project || e.project === project) &&
            (!category || e.category === category) &&
            (!tag || e.tags.includes(tag)) &&
            [e.title, e.notes].some((s) =>
              s.toLowerCase().includes(search.trim().toLowerCase()),
            )
          : active(e) > 0,
      );
  const archived = data?.archived ?? [];
  const projects = unique([
      ...entries.map((e) => e.project),
      ...archived,
      ...labels("Project"),
    ]),
    categories = unique([
      ...entries.map((e) => e.category),
      ...labels("Category"),
    ]),
    tags = unique([...entries.flatMap((e) => e.tags), ...labels("Tag")]);
  const recent: Entry[] = [];
  for (const e of entries) {
    if (
      e.state === "finished" &&
      !archived.includes(e.project) &&
      !recent.some((r) => r.title === e.title && r.project === e.project)
    )
      recent.push(e);
    if (recent.length === 3) break;
  }
  const totals = aggregate(
    matches.filter(
      (e) => e.end_at && (history || Date.parse(e.end_at) <= +end),
    ),
  );
  async function persist(path: string, value: object) {
    try {
      await api(path, { version: data!.settings_version, value });
    } finally {
      await sync();
    }
  }
  const save = useCallback<Save>(
    (change) => persist("settings", { ...prefs, ...change }),
    [prefs, data?.settings_version, load],
  );
  async function sync() {
    channel.current?.postMessage("changed");
    await load();
  }
  async function mutate(
    path: string,
    body: object,
    done: (value: any) => void,
  ) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      const result = await api(path, body);
      done(result);
    } catch (e: any) {
      fail(e.message);
    } finally {
      await sync();
      setBusy(false);
    }
  }
  function action(
    name: string,
    repeat?: Pick<Entry, "title" | "project" | "category" | "tags">,
  ) {
    void mutate(
      "timer",
      {
        action: name,
        version: data?.version,
        title: repeat?.title ?? title,
        project: repeat?.project,
        category: repeat?.category,
        tags: repeat?.tags,
      },
      (result) => {
        review(result.finished);
        switchMode(false);
        write("");
        select("");
      },
    );
  }
  function visibility(e: RefEntry, restore = false) {
    void mutate(
      "entries/visibility",
      { id: e.id, revision: e.revision, restore },
      (result) => {
        remember(restore ? undefined : result);
        review(undefined);
      },
    );
  }
  const last = entries.find((e) => e.id === finished);
  const time = timer ? elapsed(timer, now) : 0;
  const open = useCallback(
    (e: Entry, duplicate = false) =>
      edit({ day: history ? today : day, entry: e, duplicate }),
    [history, today, day],
  );
  return (
    <main className="home">
      <header>
        {brand}
        <AccountMenu email={user.email} />
      </header>
      <div className="toolbar">
        <nav className="views">
          {[false, true].map((h) => (
            <button
              key={String(h)}
              aria-pressed={!panel && !reports && history === h}
              onClick={() => {
                panelSet(null);
                setSaved(undefined);
                showReports(false);
                browse(h);
                select("");
              }}
            >
              {h ? <History size={17} /> : <CalendarDays size={17} />}
              {h ? "History" : "Today"}
            </button>
          ))}
          <button
            aria-pressed={reports}
            onClick={() => {
              panelSet(null);
              showReports(true);
            }}
          >
            <ChartColumn size={17} />
            Reports
          </button>
          {(["Goals", "Customize"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={panel === v}
              onClick={() => {
                showReports(false);
                panelSet(v);
                setSaved(undefined);
              }}
            >
              {v === "Goals" ? (
                <Target size={17} />
              ) : (
                <SlidersHorizontal size={17} />
              )}
              {v}
            </button>
          ))}
        </nav>
        {!panel && !reports && !history && (
          <div className="nav">
            <button
              aria-label="Previous day"
              onClick={() => select(dateKey(new Date(+start - 1)))}
            >
              <ChevronLeft />
            </button>
            <input
              aria-label="Day"
              type="date"
              max={today}
              value={day}
              onChange={(e) => select(e.target.value)}
            />
            <button
              aria-label="Next day"
              disabled={day >= today}
              onClick={() => select(dateKey(end))}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      {error && (
        <div role="alert">
          {error}{" "}
          <button
            onClick={() => {
              fail("");
              void load();
            }}
          >
            Refresh
          </button>
        </div>
      )}
      {loadError && (
        <div role="alert">
          Could not refresh activities. {loadError}{" "}
          <button onClick={() => void load()}>Retry</button>
        </div>
      )}
      {!data && !error && !loadError && <p>Loading activities…</p>}
      {data && (
        <>
          {((!panel && !reports && !history) || timer) && (
            <section className="tracker card" aria-label="Activity timer">
              <div className="line">
                <div className="timer-label">
                  <Timer size={18} />
                  {timer
                    ? timer.state === "running"
                      ? "Running"
                      : "Paused"
                    : "Activity timer"}
                </div>
                <time>{duration(time)}</time>
              </div>
              {timer && (
                <div className="line current">
                  <h3>{timer.title}</h3>
                  <div className="actions">
                    <button
                      disabled={busy}
                      onClick={() =>
                        action(timer.state === "running" ? "pause" : "resume")
                      }
                    >
                      {timer.state === "running" ? (
                        <>
                          <Pause size={16} />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play size={16} />
                          Resume
                        </>
                      )}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => switchMode(!switching)}
                    >
                      <ArrowRightLeft size={16} />
                      {switching ? "Cancel" : "Switch"}
                    </button>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => action("stop")}
                    >
                      <Square size={14} fill="currentColor" />
                      Stop
                    </button>
                  </div>
                </div>
              )}
              {time >= 8 * 3600000 && (
                <aside>
                  This timer has run for over 8 hours. Check the intervals when
                  you stop.
                </aside>
              )}
              {(!timer || switching) && (
                <>
                  <form
                    className="timer-start"
                    onSubmit={(event) => {
                      event.preventDefault();
                      action(timer ? "switch" : "start");
                    }}
                  >
                    <input
                      aria-label="Timer activity"
                      placeholder={
                        timer ? "What’s next?" : "What are you working on?"
                      }
                      maxLength={150}
                      value={title}
                      onChange={(e) => write(e.target.value)}
                      required
                    />
                    <button
                      className="primary"
                      disabled={busy || !title.trim()}
                    >
                      <Play size={16} fill="currentColor" />
                      {timer ? "Switch now" : "Start timer"}
                    </button>
                  </form>
                  {prefs.templates.length > 0 && (
                    <div className="recent">
                      <small>Start from template</small>
                      {prefs.templates.map((t) => (
                        <button
                          key={t.id}
                          disabled={busy}
                          onClick={() => action(timer ? "switch" : "start", t)}
                        >
                          <Play size={12} />
                          {t.title}
                        </button>
                      ))}
                    </div>
                  )}
                  {recent.length > 0 && (
                    <div className="recent">
                      <small>Repeat</small>
                      {recent.map((e) => (
                        <button
                          key={e.id}
                          disabled={busy}
                          onClick={() => action(timer ? "switch" : "start", e)}
                        >
                          {e.title}
                          {e.project ? " · " + e.project : ""}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          )}
          {last && (
            <aside className="line">
              Saved “{last.title}”{" "}
              <button
                onClick={() => {
                  open(last);
                  review(undefined);
                }}
              >
                Add results or edit
              </button>
            </aside>
          )}
          {undo && (
            <aside className="line" role="status">
              Activity deleted{" "}
              <button disabled={busy} onClick={() => visibility(undo, true)}>
                Undo
              </button>
            </aside>
          )}
          <datalist id="project-list">
            {projects
              .filter((p) => !archived.includes(p))
              .map((p) => (
                <option key={p}>{p}</option>
              ))}
          </datalist>
          <datalist id="category-list">
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </datalist>
          {draft && (
            <Editor
              draft={draft}
              prefs={prefs}
              entries={entries}
              templates={data.templates}
              onTemplates={(templates) => {
                set((previous) =>
                  previous ? { ...previous, templates } : previous,
                );
                void sync();
              }}
              close={(saved) => {
                edit(undefined);
                if (saved) {
                  review(undefined);
                  void sync();
                }
              }}
            />
          )}
          {panel === "Goals" ? (
            <Goals
              data={data}
              prefs={prefs}
              now={now}
              save={(g) => persist("goals", g)}
            />
          ) : panel === "Customize" ? (
            <Customize prefs={prefs} save={save} entries={entries} />
          ) : reports ? (
            <Reports
              prefs={prefs}
              save={save}
              initial={saved}
              goals={data.goals}
              entries={entries}
              now={
                timer?.state === "running"
                  ? now
                  : Math.max(
                      Date.parse(data.now),
                      Math.floor(now / 60000) * 60000,
                    )
              }
              edit={open}
            />
          ) : (
            <>
              {history && (
                <section className="card filters">
                  <input
                    type="search"
                    placeholder="Search titles and notes"
                    aria-label="Search history"
                    value={search}
                    onChange={(e) => find(e.target.value)}
                  />
                  <div className="line">
                    {[
                      {
                        name: "Project",
                        value: project,
                        options: projects,
                        set: choose,
                      },
                      {
                        name: "Category",
                        value: category,
                        options: categories,
                        set: categorize,
                      },
                      { name: "Tag", value: tag, options: tags, set: tagged },
                    ].map((f) => (
                      <select
                        key={f.name}
                        aria-label={f.name}
                        value={f.value}
                        onChange={(e) => f.set(e.target.value)}
                      >
                        <option value="">{f.name}</option>
                        {f.options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                            {f.name === "Project" && archived.includes(o)
                              ? " (archived)"
                              : ""}
                          </option>
                        ))}
                      </select>
                    ))}
                    <button
                      onClick={() => {
                        choose("");
                        find("");
                        categorize("");
                        tagged("");
                      }}
                    >
                      Clear
                    </button>
                  </div>
                  {project && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        mutate(
                          "projects/archive",
                          { project, archive: !archived.includes(project) },
                          () => {},
                        )
                      }
                    >
                      {archived.includes(project) ? (
                        <>
                          <ArchiveRestore size={16} />
                          Restore project
                        </>
                      ) : (
                        <>
                          <Archive size={16} />
                          Archive project
                        </>
                      )}
                    </button>
                  )}
                </section>
              )}
              <section className="dash">
                {(history
                  ? ["Time tracked", "Results"]
                  : layout(prefs).filter((k) => !prefs.hidden.includes(k))
                ).map((k) => {
                  if (k === "Goals")
                    return (
                      <GoalSummary
                        key={k}
                        goals={data.goals}
                        entries={entries}
                        now={Math.min(now, +end)}
                        at={Math.min(now, +end - 1)}
                      />
                    );
                  const item = prefs.reports.find((r) => r.id === k);
                  if (item)
                    return (
                      <PinnedReport
                        key={k}
                        item={item}
                        entries={entries}
                        now={now}
                        open={() => {
                          setSaved(item);
                          showReports(true);
                        }}
                      />
                    );
                  return (
                    <div className="card stat" key={k}>
                      {k === "Results" ? <Target /> : <Clock3 />}
                      {k}
                      <strong>
                        {k === "Results"
                          ? Array.from(
                              totals,
                              ([k, v]) => v.toLocaleString() + " " + k,
                            ).join(" · ") || "Unrecorded"
                          : duration(
                              matches.reduce((s, e) => s + active(e), 0),
                            )}
                      </strong>
                    </div>
                  );
                })}
              </section>
              <div className="toolbar">
                <h2>
                  {history
                    ? "History"
                    : day === today
                      ? "Today"
                      : start.toLocaleDateString(undefined, {
                          ...dateOptions(),
                          month: "short",
                          day: "numeric",
                        })}{" "}
                  <small>· {matches.length}</small>
                </h2>
                <button className="primary" onClick={() => edit({ day })}>
                  <Plus size={18} />
                  Log activity
                </button>
              </div>
              {!matches.length && (
                <div className="card empty">
                  {history
                    ? "No matching activities."
                    : "No activities logged for this day."}
                </div>
              )}
              {matches.map((e) => (
                <article key={e.id} className="card activity">
                  <div className="line">
                    <small>
                      {history || dateKey(new Date(e.start_at)) !== day
                        ? stamp(e.start_at)
                        : clock(e.start_at)}{" "}
                      –{" "}
                      {e.end_at
                        ? dateKey(new Date(e.end_at)) ===
                          dateKey(new Date(e.start_at))
                          ? clock(e.end_at)
                          : stamp(e.end_at)
                        : "Now"}
                    </small>
                    <time>{duration(active(e))}</time>
                  </div>
                  <div className="line">
                    <h3>{e.title}</h3>
                    {e.state === "finished" ? (
                      <div className="actions">
                        <button
                          aria-label={"Edit " + e.title}
                          title="Edit"
                          onClick={() => open(e)}
                        >
                          <Pencil size={17} />
                        </button>
                        <button
                          aria-label={"Duplicate " + e.title}
                          title="Duplicate"
                          onClick={() => open(e, true)}
                        >
                          <Copy size={17} />
                        </button>
                        <button
                          aria-label={"Delete " + e.title}
                          title="Delete"
                          disabled={busy}
                          onClick={() => visibility(e)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    ) : (
                      <small>{e.state}</small>
                    )}
                  </div>
                  <div className="entry-labels">
                    {[e.project, e.category, ...e.tags].map((name, i) => {
                      const kind =
                        i === 0 ? "Project" : i === 1 ? "Category" : "Tag";
                      const color = prefs.labels.find(
                        (l) => l.kind === kind && l.name === name,
                      )?.color;
                      return (
                        name && (
                          <span key={i}>
                            {color && (
                              <i
                                className="swatch"
                                style={{ background: color }}
                              />
                            )}
                            {i > 1 ? "#" : ""}
                            {name}
                          </span>
                        )
                      );
                    })}
                  </div>
                  {e.measurements?.map((m) => (
                    <p key={m.id}>
                      {fieldName(m)} · {m.value}
                    </p>
                  ))}
                  {e.notes && <p>{e.notes}</p>}
                  {e.intervals.length > 1 && (
                    <details>
                      <summary>{e.intervals.length} active intervals</summary>
                      {e.intervals.map((r) => (
                        <small key={r.start_at}>
                          {stamp(r.start_at)} –{" "}
                          {r.end_at ? stamp(r.end_at) : "Now"}
                        </small>
                      ))}
                    </details>
                  )}
                  {elapsed(e, now) >= 28800000 && (
                    <small>Long session · Check times</small>
                  )}
                  <div className="results">
                    {e.outcomes
                      .map((o) => o.value + " " + o.unit)
                      .join(" · ") ||
                      (e.measurements?.length ? "" : "Results unrecorded")}
                  </div>
                </article>
              ))}
            </>
          )}
        </>
      )}
    </main>
  );
}
