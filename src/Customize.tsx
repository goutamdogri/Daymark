import { useState, type FormEvent } from "react";
import { ArrowUp, ArrowDown, Trash2 } from "lucide-react";
import {
  cards,
  layout,
  fieldName,
  type Preferences,
  type Save,
} from "./personal";
import { unique, type Entry } from "./activity";
const sections = ["Display", "Dashboard", "Labels", "Fields", "Templates"];
export default function Customize({
  prefs: p,
  entries,
  save,
}: {
  prefs: Preferences;
  entries: Entry[];
  save: Save;
}) {
  const [section, show] = useState("Display");
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const [kind, setKind] = useState<"Project" | "Category" | "Tag">("Category");
  const order = layout(p);
  const labels = unique([
    ...entries.flatMap((e) =>
      kind === "Tag" ? e.tags : [kind === "Project" ? e.project : e.category],
    ),
    ...p.labels.filter((l) => l.kind === kind).map((l) => l.name),
  ]);
  async function update(change: Partial<Preferences>, form?: HTMLFormElement) {
    wait(true);
    fail("");
    say("");
    try {
      await save(change);
      form?.reset();
      say("Saved");
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const val = (k: string) => String(f.get(k) ?? "").trim();
    const name = val("name");
    const id = crypto.randomUUID();
    if (section === "Display")
      return update({
        theme: val("theme") as Preferences["theme"],
        zone: val("zone"),
        hour24: f.has("hour24"),
        sunday: f.has("sunday"),
      });
    if (!name) return fail("Enter a name.");
    if (section === "Labels")
      return update(
        {
          labels: [
            ...p.labels.filter((l) => l.kind !== kind || l.name !== name),
            { name, kind, color: val("color") },
          ],
        },
        e.currentTarget,
      );
    if (section === "Fields") {
      const field = {
        name,
        id,
        kind: val("type") as "Count" | "Rating" | "Text",
        unit: val("unit"),
      };
      if (p.fields.some((f) => fieldName(f) === fieldName(field)))
        return fail("Choose a different name or unit.");
      return update({ fields: [...p.fields, field] }, e.currentTarget);
    }
    if (p.templates.some((t) => t.title === name))
      return fail("This template already exists.");
    return update(
      {
        templates: [
          ...p.templates,
          {
            title: name,
            id,
            fields: f.getAll("fields").map(String),
            category: val("category"),
            project: val("project"),
            tags: val("tags")
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean),
          },
        ],
      },
      e.currentTarget,
    );
  }
  function reorder(i: number, d: number) {
    const next = [...order];
    next.splice(i + d, 0, ...next.splice(i, 1));
    void update({ cards: next });
  }
  return (
    <div className="personal">
      <div className="line">
        <h2>Customize</h2>
        <span role="status">{busy ? "Saving…" : notice}</span>
      </div>
      <nav className="subnav" aria-label="Customization sections">
        {sections.map((s) => (
          <button
            key={s}
            aria-pressed={section === s}
            onClick={() => {
              show(s);
              fail("");
              say("");
            }}
          >
            {s}
          </button>
        ))}
      </nav>
      {error && <div role="alert">{error}</div>}
      <fieldset className="settings" disabled={busy}>
        {section === "Dashboard" ? (
          <section className="card">
            <h3>Today cards</h3>
            <small>
              Choose what appears on Today. Save a report in Reports to add a
              shortcut here.
            </small>
            {order.map((k, i) => {
              const title = p.reports.find((r) => r.id === k)?.name ?? k;
              return (
                <div key={k} className="line setting-item">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!p.hidden.includes(k)}
                      onChange={(event) =>
                        update({
                          hidden: event.target.checked
                            ? p.hidden.filter((v) => v !== k)
                            : [...p.hidden, k],
                        })
                      }
                    />
                    {title}
                  </label>
                  <div className="actions">
                    <button
                      disabled={!i}
                      aria-label={"Move up " + title}
                      onClick={() => reorder(i, -1)}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      disabled={i === order.length - 1}
                      aria-label={"Move down " + title}
                      onClick={() => reorder(i, 1)}
                    >
                      <ArrowDown size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
            <button onClick={() => update({ cards, hidden: [] })}>
              Reset layout
            </button>
          </section>
        ) : (
          <form className="card" onSubmit={submit} key={section}>
            {section === "Display" && (
              <>
                <h3>Appearance and calendar</h3>
                <div className="row">
                  <label>
                    Theme
                    <select name="theme" defaultValue={p.theme}>
                      <option>Light</option>
                      <option>Dark</option>
                      <option>System</option>
                    </select>
                  </label>
                  <label>
                    Time zone
                    <select name="zone" defaultValue={p.zone}>
                      <option value="">Browser default</option>
                      {unique([
                        "UTC",
                        "Asia/Kolkata",
                        ...Intl.supportedValuesOf("timeZone"),
                        p.zone,
                      ]).map((z) => (
                        <option key={z}>{z}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="check">
                  <input
                    type="checkbox"
                    name="hour24"
                    defaultChecked={p.hour24}
                  />
                  Use 24-hour time
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    name="sunday"
                    defaultChecked={p.sunday}
                  />
                  Start weeks on Sunday instead of Monday
                </label>
                <small>
                  Time zone and week start apply to Today, goals, history and
                  reports.
                </small>
              </>
            )}
            {section === "Labels" && (
              <>
                <h3>Projects, categories and tags</h3>
                <label>
                  Label type
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as typeof kind)}
                  >
                    <option>Category</option>
                    <option>Project</option>
                    <option>Tag</option>
                  </select>
                </label>
                <div className="row">
                  <label>
                    Name
                    <input
                      required
                      name="name"
                      list="known-labels"
                      maxLength={80}
                    />
                    <datalist id="known-labels">
                      {labels.map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                    </datalist>
                  </label>
                  <label>
                    Color
                    <input type="color" name="color" defaultValue="#23765d" />
                  </label>
                </div>
                <small>
                  Enter an existing name to update its color. Removing a
                  shortcut keeps old entries.
                </small>
              </>
            )}
            {section === "Fields" && (
              <>
                <h3>Custom fields</h3>
                <label>
                  Field name
                  <input
                    name="name"
                    maxLength={80}
                    required
                    placeholder="Focus"
                  />
                </label>
                <div className="row">
                  <label>
                    Type
                    <select name="type">
                      <option value="Count">Number · sum</option>
                      <option value="Rating">Rating · average (1–5)</option>
                      <option value="Text">Text · history only</option>
                    </select>
                  </label>
                  <label>
                    Unit (optional)
                    <input name="unit" maxLength={24} placeholder="pages" />
                  </label>
                </div>
                <small>
                  Entries keep the original field type and unit even after you
                  remove a field.
                </small>
              </>
            )}
            {section === "Templates" && (
              <>
                <h3>Activity templates</h3>
                <label>
                  Activity name
                  <input
                    name="name"
                    maxLength={80}
                    required
                    placeholder="Study session"
                  />
                </label>
                <div className="row">
                  <label>
                    Project
                    <input name="project" list="project-list" maxLength={80} />
                  </label>
                  <label>
                    Category
                    <input
                      name="category"
                      list="category-list"
                      maxLength={80}
                    />
                  </label>
                </div>
                <label>
                  Tags
                  <input name="tags" placeholder="Separate with commas" />
                </label>
                <b>Optional fields</b>
                {!p.fields.length && (
                  <p>Add custom fields in Fields to include them here.</p>
                )}
                {p.fields.map((f) => (
                  <label className="check" key={f.id}>
                    <input type="checkbox" name="fields" value={f.id} />
                    {fieldName(f)}
                  </label>
                ))}
              </>
            )}
            <div className="line minor">
              <button className="primary">
                {section === "Display"
                  ? "Save preferences"
                  : section === "Labels"
                    ? "Save label"
                    : section === "Fields"
                      ? "Add field"
                      : "Save template"}
              </button>
            </div>
          </form>
        )}
        {section === "Labels" &&
          p.labels
            .filter((l) => l.kind === kind)
            .map((l) => (
              <Item
                key={l.name}
                color={l.color}
                name={l.name}
                remove={() =>
                  update({ labels: p.labels.filter((v) => v !== l) })
                }
              />
            ))}
        {section === "Fields" &&
          p.fields.map((f) => (
            <Item
              key={f.id}
              name={fieldName(f) + " · " + f.kind}
              remove={() =>
                update({
                  fields: p.fields.filter((v) => v.id !== f.id),
                  templates: p.templates.map((t) => ({
                    ...t,
                    fields: t.fields.filter((id) => id !== f.id),
                  })),
                })
              }
            />
          ))}
        {section === "Templates" &&
          p.templates.map((t) => (
            <Item
              key={t.id}
              name={t.title}
              remove={() =>
                update({ templates: p.templates.filter((v) => v.id !== t.id) })
              }
            />
          ))}
      </fieldset>
    </div>
  );
}
function Item({
  name,
  color,
  remove,
}: {
  name: string;
  color?: string;
  remove: () => void;
}) {
  return (
    <div className="card line">
      <span>
        {color && <i className="swatch" style={{ background: color }} />}
        {name}
      </span>
      <button type="button" aria-label={"Remove " + name} onClick={remove}>
        <Trash2 size={17} />
      </button>
    </div>
  );
}
