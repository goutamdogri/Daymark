import { useRef, useEffect, useState, type FormEvent } from "react";
import { Trash2, X } from "lucide-react";
import { api } from "./api";
import { dateKey, local, stamp, type Entry } from "./activity";

export type Draft = { entry?: Entry; duplicate?: boolean; day: string };
export default function Editor({
  draft,
  entries,
  close,
}: {
  draft: Draft;
  entries: Entry[];
  close: (saved?: boolean) => void;
}) {
  const { entry: e, duplicate, day } = draft;
  const editing = e && !duplicate;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [fields, setFields] = useState(e?.outcomes.map((_, i) => i + 1) ?? []);
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const [byMinutes, toggle] = useState(false);
  const [parts, change] = useState(() => {
    const end =
      day === dateKey(new Date())
        ? Math.floor(Date.now() / 60000) * 60000
        : +new Date(day + "T12:00");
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
  const times = parts.map((p) => ({
    start: +new Date(p.start),
    end: byMinutes
      ? +new Date(p.start) + Number(minutes) * 60000
      : +new Date(p.end),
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
    if (conflict || busy) return;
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
        outcomes: fields.map((id) => ({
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
        <label>
          Notes
          <input
            name="notes"
            maxLength={4000}
            defaultValue={e?.notes}
            placeholder="Optional reflection"
          />
        </label>
        {fields.map((id) => (
          <div className="row" key={id}>
            <label>
              Result
              <input
                name={"unit" + id}
                required
                maxLength={64}
                defaultValue={e?.outcomes[id - 1]?.unit}
                placeholder="Pages read"
              />
            </label>
            <label>
              Amount
              <input
                name={"value" + id}
                type="number"
                min="0"
                step="any"
                required
                defaultValue={e?.outcomes[id - 1]?.value}
              />
            </label>
            <button
              type="button"
              aria-label="Remove result"
              onClick={() => setFields(fields.filter((i) => i !== id))}
            >
              <Trash2 size={18} />
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={fields.length >= 20}
          onClick={() => setFields([...fields, (fields.at(-1) ?? 0) + 1])}
        >
          + Add result
        </button>
        {error && <div role="alert">{error}</div>}
        <div className="row">
          <button type="button" disabled={busy} onClick={() => close()}>
            Cancel
          </button>
          <button className="primary" disabled={busy || !!conflict}>
            {editing ? "Save changes" : "Save activity"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
