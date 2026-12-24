import { useMemo, useRef, useState } from "react";
import { Star, Trash2, X } from "lucide-react";
import { api } from "./api";
import type { Entry } from "./activity";
import "./results.css";

const key = (s: string) => s.trim().toLowerCase();
type Row = { id: number; unit: string; value?: number };
type Props = {
  entries: Entry[];
  initial: Entry["outcomes"];
  templates: string[];
  onTemplates: (names: string[]) => void;
  pinning: boolean;
  setPinning: (busy: boolean) => void;
};

export default function ResultFields({
  entries,
  initial,
  templates,
  onTemplates,
  pinning,
  setPinning,
}: Props) {
  const [rows, setRows] = useState<Row[]>(() =>
    initial.map((o, i) => ({ ...o, id: i + 1 })),
  );
  const next = useRef(initial.length + 1);
  const [error, fail] = useState("");
  const [open, show] = useState<number | null>(null);
  const [highlight, select] = useState(-1);
  const [expanded, expand] = useState(false);
  const names = useMemo(() => {
    const known = new Map<string, string>();
    for (const name of templates) known.set(key(name), name);
    for (const e of entries)
      for (const { unit } of e.outcomes)
        if (!known.has(key(unit))) known.set(key(unit), unit);
    return known;
  }, [entries, templates]);
  const pinned = (name: string) => templates.some((t) => key(t) === key(name));
  async function pin(name: string, save: boolean) {
    if (!name.trim() || pinning) return;
    setPinning(true);
    fail("");
    try {
      onTemplates(
        await api("result-templates", {
          name: names.get(key(name)) ?? name.trim(),
          pinned: save,
        }),
      );
    } catch (e: any) {
      fail(e.message);
    } finally {
      setPinning(false);
    }
  }
  function rename(id: number, unit: string) {
    setRows((list) => list.map((r) => (r.id === id ? { ...r, unit } : r)));
    select(-1);
  }
  function focus(id: number, amount: boolean) {
    requestAnimationFrame(() =>
      document.getElementById((amount ? "amount-" : "result-") + id)?.focus(),
    );
  }
  function choose(id: number, name: string) {
    rename(id, name);
    show(null);
    focus(id, true);
  }
  function add(unit = "") {
    const existing = unit && rows.find((r) => key(r.unit) === key(unit));
    if (existing) return focus(existing.id, true);
    const empty = unit && rows.find((r) => !r.unit.trim());
    if (empty) return choose(empty.id, unit);
    const id = next.current++;
    setRows([...rows, { id, unit }]);
    focus(id, !!unit);
  }
  return (
    <section className="result-fields" aria-label="Results">
      <div className="line">
        <b>Results</b>
        <button
          type="button"
          disabled={rows.length >= 20}
          onClick={() => add()}
        >
          + Add result
        </button>
      </div>
      <small>
        {templates.length
          ? "Choose a template or add a new result."
          : "Star a result name to reuse it as a template."}
      </small>
      {templates.length > 0 && (
        <div className="templates">
          {(expanded ? templates : templates.slice(0, 5)).map((name) => (
            <span key={name}>
              <button
                type="button"
                disabled={rows.length >= 20}
                onClick={() => add(name)}
                aria-label={"Use template " + name}
              >
                <Star size={14} fill="currentColor" />
                {name}
              </button>
              <button
                type="button"
                disabled={pinning}
                title="Unpin template"
                aria-label={"Unpin template " + name}
                onClick={() => pin(name, false)}
              >
                <X size={14} />
              </button>
            </span>
          ))}
          {templates.length > 5 && (
            <button type="button" onClick={() => expand(!expanded)}>
              {expanded ? "Show fewer" : "Show all (" + templates.length + ")"}
            </button>
          )}
        </div>
      )}
      {rows.map(({ id, unit, value }) => {
        const matches = [...names.values()]
          .filter((name) => key(name).includes(key(unit)))
          .slice(0, 8);
        const visible = open === id && matches.length > 0;
        const saved = pinned(unit);
        const listId = "suggestions-" + id;
        return (
          <div className="result-row" key={id}>
            <input type="hidden" name="resultId" value={id} />
            <div className="result-name">
              <label htmlFor={"result-" + id}>Result name</label>
              <input
                id={"result-" + id}
                name={"unit" + id}
                value={unit}
                required
                maxLength={64}
                placeholder="Pages read"
                autoComplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={visible}
                aria-controls={visible ? listId : undefined}
                aria-activedescendant={
                  visible && matches[highlight]
                    ? listId + "-" + highlight
                    : undefined
                }
                onFocus={() => {
                  show(id);
                  select(-1);
                }}
                onChange={(e) => {
                  rename(id, e.target.value);
                  show(id);
                }}
                onBlur={() => {
                  show(null);
                  const canonical = names.get(key(unit));
                  if (canonical) rename(id, canonical);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && visible) {
                    e.preventDefault();
                    show(null);
                  } else if (
                    matches.length &&
                    (e.key === "ArrowDown" || e.key === "ArrowUp")
                  ) {
                    e.preventDefault();
                    show(id);
                    const index =
                      e.key === "ArrowDown"
                        ? (highlight + 1) % matches.length
                        : highlight <= 0
                          ? matches.length - 1
                          : highlight - 1;
                    select(index);
                    requestAnimationFrame(() =>
                      document
                        .getElementById(listId + "-" + index)
                        ?.scrollIntoView({ block: "nearest" }),
                    );
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    choose(
                      id,
                      visible && matches[highlight]
                        ? matches[highlight]
                        : (names.get(key(unit)) ?? unit),
                    );
                  }
                }}
              />
              {visible && (
                <div
                  className="result-options"
                  role="listbox"
                  id={listId}
                  aria-label="Result suggestions"
                >
                  {matches.map((name, i) => (
                    <div
                      role="option"
                      aria-selected={i === highlight}
                      id={listId + "-" + i}
                      key={name}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(id, name)}
                    >
                      {name}
                      <small>{pinned(name) ? "Pinned" : "Recent"}</small>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button
              className="pin-name"
              type="button"
              aria-label={saved ? "Unpin result" : "Pin result as template"}
              title={saved ? "Unpin result" : "Pin result as template"}
              aria-pressed={saved}
              disabled={pinning || !unit.trim()}
              onClick={() => pin(unit, !saved)}
            >
              <Star size={19} fill={saved ? "currentColor" : "none"} />
            </button>
            <label>
              Amount
              <input
                name={"value" + id}
                id={"amount-" + id}
                type="number"
                min="0"
                step="any"
                required
                defaultValue={value}
              />
            </label>
            <button
              type="button"
              aria-label="Remove result"
              onClick={() => setRows(rows.filter((r) => r.id !== id))}
            >
              <Trash2 size={17} />
            </button>
          </div>
        );
      })}
      {error && <div role="alert">{error}</div>}
    </section>
  );
}
