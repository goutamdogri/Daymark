import { parseLocal } from "./calendar";
import { fieldName, type Preferences } from "./personal";
import ResultFields from "./ResultFields";
import { useRef, useLayoutEffect, useState, type FormEvent } from "react";
import { Trash2, X } from "lucide-react";
import { api } from "./api";
import { dateKey, local, stamp, type Entry } from "./activity";

export type Draft = { entry?: Entry; duplicate?: boolean; day: string };
export default function Editor({
  prefs,
  draft,
  entries,
  templates,
  onTemplates,
  close,
}: {
  prefs: Preferences;
  draft: Draft;
  entries: Entry[];
  templates: string[];
  onTemplates: (names: string[]) => void;
  close: (saved?: boolean) => void;
}) {
  const { entry: e, duplicate, day } = draft;
  const previous = e?.measurements ?? [];
  const fields = [
    ...previous,
    ...prefs.fields.filter((f) => !previous.some((v) => v.id === f.id)),
  ];
  const [active, activate] = useState<string[]>(
    previous.length
      ? previous.map((f) => f.id)
      : (prefs.templates.find((t) => t.title === e?.title)?.fields ?? []),
  );
  const selected = fields.filter((f) => active.includes(f.id));
  function input(name: string) {
    return dialog.current!.querySelector<HTMLInputElement>(
      "input[name=" + name + "]",
    )!;
  }
  function applyTemplate(id: string) {
    const t = prefs.templates.find((t) => t.id === id);
    if (!t) return;
    for (const key of ["title", "project", "category"] as const)
      input(key).value = t[key];
    input("tags").value = t.tags.join(", ");
    activate(t.fields);
  }
  const editing = e && !duplicate;
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const [pinning, setPinning] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const [byMinutes, toggle] = useState(false);
  const [parts, change] = useState(() => {
    const end =
      day === dateKey(new Date())
        ? Math.floor(Date.now() / 60000) * 60000
        : parseLocal(day + "T12:00");
    const shift = duplicate && e?.end_at ? end - Date.parse(e.end_at) : 0;
    return e
      ? e.intervals.map((r, i) => ({
          id: i,
          start: local(new Date(Date.parse(r.start_at) + shift)),
          end: local(new Date(Date.parse(r.end_at!) + shift)),
        }))
      : [
          {
            id: 0,
            start: local(new Date(end - 1800000)).slice(0, 16),
            end: local(new Date(end)).slice(0, 16),
          },
        ];
  });
  const [minutes, setMinutes] = useState("30");
  function instant(s: string, original?: string | null) {
    if (
      editing &&
      original &&
      parseLocal(local(new Date(original))) === parseLocal(s)
    )
      return Date.parse(original);
    return parseLocal(s);
  }
  const times = parts.map((p) => ({
    start: instant(p.start, e?.intervals[p.id]?.start_at),
    end: byMinutes
      ? instant(p.start, e?.intervals[p.id]?.start_at) + Number(minutes) * 60000
      : instant(p.end, e?.intervals[p.id]?.end_at),
  }));
  const conflict = entries
    .filter((other) => !editing || other.id !== e.id)
    .flatMap((other) => other.intervals.map((span) => ({ span, other })))
    .find(({ span }) =>
      times.some(
        (p) =>
          p.start < (span.end_at ? Date.parse(span.end_at) : Infinity) &&
          p.end > Date.parse(span.start_at),
      ),
    );
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (conflict || busy || pinning) return;
    const f = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await api("entries", {
        ...(editing ? { id: e.id, revision: e.revision } : {}),
        title: f.get("title"),
        notes: f.get("notes"),
        project: f.get("project"),
        category: f.get("category"),
        tags: [
          ...new Set(
            String(f.get("tags"))
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          ),
        ],
        intervals: times.map((t) => ({
          start_at: new Date(t.start).toISOString(),
          end_at: new Date(t.end).toISOString(),
        })),
        measurements: selected.flatMap((m) => {
          const value = String(f.get("field-" + m.id) ?? "").trim();
          return value
            ? [{ ...m, value: m.kind === "Text" ? value : Number(value) }]
            : [];
        }),
        outcomes: f.getAll("resultId").map((id) => ({
          unit: f.get("unit" + id),
          value: Number(f.get("value" + id)),
        })),
      });
      close(true);
    } catch (err: any) {
      fail(err.message);
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <form className="card" onSubmit={save}>
        <div className="line">
          <h2 id="editor-title">
            {editing
              ? "Edit activity"
              : duplicate
                ? "Duplicate activity"
                : "Log activity"}
          </h2>
          <button
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={() => close()}
          >
            <X />
          </button>
        </div>
        {!e && prefs.templates.length > 0 && (
          <label>
            Activity template
            <select
              defaultValue=""
              onChange={(ev) => applyTemplate(ev.target.value)}
            >
              <option value="" disabled>
                Choose a template
              </option>
              {prefs.templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Activity
          <input
            name="title"
            autoFocus
            required
            maxLength={150}
            defaultValue={e?.title}
            placeholder="What did you work on?"
          />
        </label>
        {parts.map((p) => (
          <div key={p.id} className="row">
            <label>
              Start
              <input
                name="start"
                required
                step="0.001"
                type="datetime-local"
                value={p.start}
                onChange={(ev) =>
                  change(
                    parts.map((r) =>
                      r === p ? { ...r, start: ev.target.value } : r,
                    ),
                  )
                }
              />
            </label>
            {byMinutes ? (
              <label>
                Minutes
                <input
                  type="number"
                  required
                  min="1"
                  value={minutes}
                  onChange={(ev) => setMinutes(ev.target.value)}
                />
              </label>
            ) : (
              <label>
                End
                <input
                  name="end"
                  required
                  step="0.001"
                  type="datetime-local"
                  value={p.end}
                  onChange={(ev) =>
                    change(
                      parts.map((r) =>
                        r === p ? { ...r, end: ev.target.value } : r,
                      ),
                    )
                  }
                />
              </label>
            )}
            {parts.length > 1 && (
              <button
                type="button"
                aria-label="Remove interval"
                onClick={() => change(parts.filter((r) => r !== p))}
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
        ))}
        <div className="line minor">
          {parts.length === 1 && (
            <button type="button" onClick={() => toggle(!byMinutes)}>
              Use {byMinutes ? "end time" : "duration"}
            </button>
          )}
          {!byMinutes && (
            <button
              type="button"
              onClick={() =>
                change([
                  ...parts,
                  { id: parts.at(-1)!.id + 1, start: "", end: "" },
                ])
              }
            >
              + Add interval
            </button>
          )}
        </div>
        {conflict && (
          <div role="alert">
            Overlaps “{conflict.other.title}” from{" "}
            {stamp(conflict.span.start_at)} to{" "}
            {conflict.span.end_at ? stamp(conflict.span.end_at) : "now"}. Adjust
            the times to save.
          </div>
        )}
        <div className="row">
          <label>
            Project
            <input
              name="project"
              list="project-list"
              maxLength={80}
              defaultValue={e?.project}
            />
          </label>
          <label>
            Category
            <input
              name="category"
              list="category-list"
              maxLength={80}
              defaultValue={e?.category}
            />
          </label>
        </div>
        <label>
          Tags
          <input
            name="tags"
            placeholder="Separate with commas"
            defaultValue={e?.tags.join(", ")}
          />
        </label>
        <div className="recent">
          {prefs.labels
            .filter((l) => l.kind === "Tag")
            .map((l) => (
              <button
                key={l.name}
                type="button"
                onClick={() => {
                  const tags = input("tags");
                  tags.value = [
                    ...new Set([
                      ...tags.value
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean),
                      l.name,
                    ]),
                  ].join(", ");
                }}
              >
                <i className="swatch" style={{ background: l.color }} />
                {l.name}
              </button>
            ))}
        </div>
        <label>
          Notes
          <input
            name="notes"
            maxLength={4000}
            defaultValue={e?.notes}
            placeholder="Optional reflection"
          />
        </label>
        {fields.length > selected.length && (
          <label>
            Add custom field
            <select
              value=""
              onChange={(ev) => activate([...active, ev.target.value])}
            >
              <option value="" disabled>
                Choose a field
              </option>
              {fields
                .filter((f) => !active.includes(f.id))
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {fieldName(f)}
                  </option>
                ))}
            </select>
          </label>
        )}
        {selected.map((m) => (
          <div className="row" key={m.id}>
            <label>
              {fieldName(m)}
              <input
                name={"field-" + m.id}
                defaultValue={previous.find((v) => v.id === m.id)?.value}
                type={m.kind === "Text" ? "text" : "number"}
                min={m.kind === "Rating" ? 1 : 0}
                max={m.kind === "Rating" ? 5 : 1e12}
                step="any"
                maxLength={1000}
                placeholder={m.kind === "Rating" ? "1–5" : "Optional"}
              />
            </label>
            <button
              type="button"
              aria-label={"Remove field " + m.name}
              onClick={() => activate(active.filter((id) => id !== m.id))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
        <ResultFields
          entries={entries}
          initial={e?.outcomes ?? []}
          templates={templates}
          onTemplates={onTemplates}
          pinning={pinning}
          setPinning={setPinning}
        />
        {error && <div role="alert">{error}</div>}
        <div className="row">
          <button type="button" disabled={busy} onClick={() => close()}>
            Cancel
          </button>
          <button className="primary" disabled={busy || pinning || !!conflict}>
            {editing ? "Save changes" : "Save activity"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
