import { useState } from "react";
import { Bookmark, Trash2 } from "lucide-react";
import {
  custom,
  preset,
  report,
  formatResults,
  midnight,
} from "./reportEngine";
import { duration, type Entry } from "./activity";
import type { Preferences, Save, Saved } from "./personal";
export function filterReport(entries: Entry[], filters: Saved["filters"]) {
  return entries.filter(
    (e) =>
      (!filters.project || e.project === filters.project) &&
      (!filters.category || e.category === filters.category) &&
      (!filters.tag || e.tags.includes(filters.tag)) &&
      [e.title, e.notes].some((t) =>
        t.toLowerCase().includes(filters.search.trim().toLowerCase()),
      ),
  );
}
export function PinnedReport({
  item,
  entries,
  now,
  open,
}: {
  item: Saved;
  entries: Entry[];
  now: number;
  open: () => void;
}) {
  const range =
    item.period === "Custom"
      ? custom(item.dates[0], item.dates[1])
      : preset(item.period, item.anchor ? midnight(item.anchor) : now);
  const data = report(filterReport(entries, item.filters), range, now);
  return (
    <button className="card report-link" onClick={open}>
      <span>
        <Bookmark size={15} />
        {item.name}
      </span>
      {!item.hiddenMetrics.includes("Active time") && (
        <b>{duration(data.ms)}</b>
      )}
      <small>
        {item.period === "Custom"
          ? item.dates.join(" – ")
          : item.anchor
            ? item.period + " · " + item.anchor
            : "This " + item.period.toLowerCase()}
      </small>
      {!item.hiddenMetrics.includes("Results") && (
        <small>
          {item.metric
            ? formatResults(
                new Map([...data.results].filter(([k]) => k === item.metric)),
              )
            : formatResults(data.results)}
        </small>
      )}
    </button>
  );
}
export function SavedReports({
  prefs,
  save,
  current,
  load,
  valid,
}: {
  prefs: Preferences;
  save: Save;
  current: Omit<Saved, "name" | "id">;
  load: (r: Saved) => void;
  valid: boolean;
}) {
  const [adding, add] = useState(false),
    [name, type] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function update(remove?: string) {
    wait(true);
    fail("");
    try {
      if (remove)
        await save({
          reports: prefs.reports.filter((v) => v.id !== remove),
          cards: prefs.cards.filter((c) => c !== remove),
          hidden: prefs.hidden.filter((c) => c !== remove),
        });
      else {
        if (prefs.reports.some((v) => v.name === name.trim()))
          throw Error("Choose a unique report name.");
        await save({
          reports: [
            ...prefs.reports,
            { ...current, id: crypto.randomUUID(), name: name.trim() },
          ],
        });
        add(false);
        type("");
      }
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="saved-reports">
      <div className="line">
        <div className="saved-links">
          {prefs.reports.map((r) => (
            <span key={r.id}>
              <button onClick={() => load(r)}>{r.name}</button>
              <button
                disabled={busy}
                aria-label={"Remove report " + r.name}
                onClick={() => update(r.id)}
              >
                <Trash2 size={14} />
              </button>
            </span>
          ))}
        </div>
        <button
          onClick={() => {
            add(!adding);
            fail("");
          }}
        >
          <Bookmark size={16} />
          {adding ? "Cancel" : "Save report"}
        </button>
      </div>
      {adding && (
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && name.trim()) void update();
          }}
        >
          <label>
            Report name
            <input
              value={name}
              onChange={(e) => type(e.target.value)}
              autoFocus
              required
              maxLength={80}
            />
          </label>
          <div className="line">
            <small>
              {current.period === "Custom" || current.anchor
                ? "Fixed dates"
                : "Current " +
                  current.period.toLowerCase() +
                  " · updates automatically"}{" "}
              · Added to Today
            </small>
            <button
              className="primary"
              disabled={!valid || busy || !name.trim()}
            >
              Save view
            </button>
          </div>
        </form>
      )}
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
