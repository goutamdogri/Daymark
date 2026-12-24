import AccountMenu from "./AccountMenu";
import CodeInput from "./CodeInput";
import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  MountainSnow,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Clock3,
  Target,
} from "lucide-react";
import Scene from "./Scene";
import {
  api,
  request,
  publish,
  authenticate,
  subscribe,
  type Session,
} from "./api";
import "./style.css";

function Brand() {
  return (
    <div className="brand">
      <MountainSnow size={32} strokeWidth={2.4} />
      Daymark
    </div>
  );
}
const titles = {
  login: "Welcome back",
  register: "Create account",
  forgot: "Reset password",
  verify: "Check your email",
  "verify-reset": "Check your email",
  complete: "Set your password",
  reset: "New password",
};
function Auth() {
  const [mode, setMode] = useState<keyof typeof titles>("login");
  const [suggestion, suggest] = useState<"login" | "register" | null>(null);
  const [address, setAddress] = useState("");
  const [challenge, setChallenge] = useState("");
  const [proof, setProof] = useState("");
  const [seconds, count] = useState(0);
  const [visible, show] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const login = mode === "login",
    emailStep = mode === "register" || mode === "forgot",
    codeStep = mode === "verify" || mode === "verify-reset";
  const recovery =
    mode === "forgot" || mode === "verify-reset" || mode === "reset";
  const first = recovery ? "forgot" : "register";
  const step = emailStep ? 1 : codeStep ? 2 : 3;
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => count(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  function go(m: typeof mode) {
    suggest(null);
    setMode(m);
    fail("");
    say("");
    show(false);
    if (m === "login" || m === "register" || m === "forgot") {
      setChallenge("");
      setProof("");
    }
  }
  async function send(email: string) {
    setAddress(email);
    let result;
    try {
      result = await request("auth/" + first, { email });
    } catch (e: any) {
      if (e.status === 409 || e.status === 404) {
        go(first);
        suggest(e.status === 409 ? "login" : "register");
      }
      throw e;
    }
    setChallenge(result.challenge);
    count(60);
    go(recovery ? "verify-reset" : "verify");
  }
  async function resend() {
    setBusy(true);
    fail("");
    try {
      await send(address);
      say("New code requested. Check your inbox.");
    } catch (e: any) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (suggestion) return go(suggestion);
    setBusy(true);
    fail("");
    say("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (login) await authenticate(data);
      else if (emailStep) await send(String(data.email).trim());
      else if (codeStep) {
        const result = await request("auth/" + mode, {
          email: address,
          challenge,
          code: data.code,
        });
        setProof(result.proof);
        setChallenge("");
        go(recovery ? "reset" : "complete");
      } else {
        const result = await request("auth/" + mode, {
          email: address,
          proof,
          password: data.password,
        });
        if (recovery) {
          go("login");
          say("Password saved. Sign in with your new password.");
        } else publish(result);
      }
    } catch (e: any) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth">
      <section className="poster">
        <Brand />
        <h1>
          Small steps,
          <br />
          <em>real progress.</em>
        </h1>
        <Scene />
      </section>
      <section className="panel">
        <form onSubmit={submit} key={mode}>
          {!login && (
            <div className="steps">
              Step {step} of 3{" "}
              <span aria-hidden="true">
                {[1, 2, 3].map((n) => (
                  <i key={n} className={n <= step ? "done" : ""} />
                ))}
              </span>
            </div>
          )}
          <h2>{titles[mode]}</h2>
          <p>
            {login ? (
              "Sign in to track your daily progress."
            ) : emailStep ? (
              recovery ? (
                "Enter your email to request a reset code."
              ) : (
                "Enter your email to get a verification code."
              )
            ) : codeStep ? (
              <>
                Enter the six-digit code sent to <b>{address}</b>. It expires in
                10 minutes.
              </>
            ) : (
              <>
                Email verified for <b>{address}</b>. Choose a password with at
                least 12 characters.
              </>
            )}
          </p>
          {notice && <aside>{notice}</aside>}
          {(login || emailStep) && (
            <label>
              Email address
              <div className="field">
                <Mail />
                <input
                  name="email"
                  defaultValue={address}
                  readOnly={busy}
                  onChange={() => {
                    if (emailStep) {
                      suggest(null);
                      fail("");
                    }
                  }}
                  autoFocus={emailStep}
                  type="email"
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                />
              </div>
            </label>
          )}
          {codeStep && <CodeInput key={challenge} />}
          {(login || step === 3) && (
            <>
              <label htmlFor="pw">{login ? "Password" : "New password"}</label>
              <div className="field">
                <LockKeyhole />
                <input
                  id="pw"
                  autoFocus={!login}
                  name="password"
                  type={visible ? "text" : "password"}
                  required
                  minLength={12}
                  maxLength={256}
                  placeholder={
                    mode === "login"
                      ? "Enter your password"
                      : "At least 12 characters"
                  }
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => show(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </>
          )}
          {mode === "login" && (
            <button
              className="forgot"
              type="button"
              onClick={() => go("forgot")}
            >
              Forgot password?
            </button>
          )}
          {error && <div role="alert">{error}</div>}
          {suggestion ? (
            <button
              type="button"
              className="primary"
              onClick={() => go(suggestion)}
            >
              {suggestion === "login" ? "Sign in" : "Create account"}{" "}
              <ArrowRight size={18} />
            </button>
          ) : (
            <button className="primary" disabled={busy}>
              {busy
                ? "Please wait…"
                : login
                  ? "Sign in"
                  : emailStep
                    ? "Send code"
                    : codeStep
                      ? "Verify code"
                      : recovery
                        ? "Save password"
                        : "Create account"}{" "}
              <ArrowRight size={18} />
            </button>
          )}
          {codeStep && (
            <div className="code-actions">
              <button type="button" disabled={busy} onClick={() => go(first)}>
                Change email
              </button>
              <button
                type="button"
                disabled={busy || seconds > 0}
                onClick={resend}
              >
                {seconds ? `Resend in ${seconds}s` : "Resend code"}
              </button>
            </div>
          )}
          {step === 3 && !login && error && (
            <button className="forgot" type="button" onClick={() => go(first)}>
              Start again
            </button>
          )}
          {suggestion !== "login" && (
            <footer>
              {mode === "login" ? "Don’t have an account? " : ""}
              <button
                type="button"
                disabled={busy}
                onClick={() => go(mode === "login" ? "register" : "login")}
              >
                {mode === "login" ? "Create account" : "Back to sign in"}
              </button>
            </footer>
          )}
        </form>
      </section>
    </main>
  );
}

type Outcome = { unit: string; value: number };
type Entry = {
  id: string;
  title: string;
  notes: string;
  start_at: string;
  end_at: string;
  outcomes: Outcome[];
};
const local = (date: Date) =>
  new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const dateKey = (d: Date) => local(d).slice(0, 10);
const clock = (s: string) =>
  new Date(s).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
function duration(ms: number) {
  const mins = Math.round(ms / 60000);
  return Math.floor(mins / 60) + "h " + (mins % 60) + "m";
}
function Editor({
  day,
  close,
}: {
  day: string;
  close: (saved?: boolean) => void;
}) {
  const [fields, setFields] = useState<number[]>([]),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const [byMinutes, toggle] = useState(false);
  const end =
    day === dateKey(new Date()) ? new Date() : new Date(day + "T12:00");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const start = new Date(String(f.get("start")));
    const finish = byMinutes
      ? new Date(+start + Number(f.get("minutes")) * 60000)
      : new Date(String(f.get("end")));
    setBusy(true);
    try {
      await api("entries", {
        title: f.get("title"),
        notes: f.get("notes"),
        start_at: start.toISOString(),
        end_at: finish.toISOString(),
        outcomes: fields.map((id) => ({
          unit: f.get("unit" + id),
          value: Number(f.get("value" + id)),
        })),
      });
      close(true);
    } catch (e: any) {
      fail(e.message);
      setBusy(false);
    }
  }
  return (
    <form className="card" onSubmit={save}>
      <h2>Log activity</h2>
      <label>
        Activity
        <input
          name="title"
          autoFocus
          required
          maxLength={150}
          placeholder="What did you work on?"
        />
      </label>
      <div className="row">
        <label>
          Start
          <input
            name="start"
            type="datetime-local"
            required
            defaultValue={local(new Date(+end - 1800000))}
          />
        </label>
        {byMinutes ? (
          <label>
            Minutes
            <input
              type="number"
              name="minutes"
              min="1"
              required
              defaultValue="30"
            />
          </label>
        ) : (
          <label>
            End
            <input
              name="end"
              type="datetime-local"
              required
              defaultValue={local(end)}
            />
          </label>
        )}
      </div>
      <button type="button" onClick={() => toggle(!byMinutes)}>
        Use {byMinutes ? "end time" : "duration"}
      </button>
      {fields.map((id) => (
        <div className="row" key={id}>
          <label>
            Result
            <input
              name={"unit" + id}
              required
              maxLength={64}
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
      <label>
        Notes
        <input
          name="notes"
          maxLength={4000}
          placeholder="Optional reflection"
        />
      </label>
      <button
        type="button"
        disabled={fields.length >= 20}
        onClick={() => setFields([...fields, (fields.at(-1) ?? 0) + 1])}
      >
        + Add result
      </button>
      {error && <div role="alert">{error}</div>}
      <div className="row">
        <button type="button" onClick={() => close()}>
          Cancel
        </button>
        <button className="primary" disabled={busy}>
          Save activity
        </button>
      </div>
    </form>
  );
}
function Today({ user }: { user: Session }) {
  const [now, tick] = useState(new Date()),
    [selected, select] = useState(""),
    [editing, edit] = useState(false),
    [version, reload] = useState(0);
  const [entries, set] = useState<Entry[] | null>(null),
    [error, fail] = useState("");
  const today = dateKey(now),
    day = selected || today;
  const start = new Date(day + "T00:00"),
    end = new Date(start);
  end.setDate(end.getDate() + 1);
  const query =
    "entries?from=" + start.toISOString() + "&to=" + end.toISOString();
  useEffect(() => {
    const id = setInterval(() => tick(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let live = true;
    set(null);
    fail("");
    api(query)
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [query, version]);
  const elapsed = (e: Entry) =>
    Math.min(+end, Date.parse(e.end_at)) -
    Math.max(+start, Date.parse(e.start_at));
  const totals = new Map<string, number>();
  entries?.forEach((e) => {
    if (Date.parse(e.end_at) <= +end)
      e.outcomes.forEach((o) =>
        totals.set(o.unit, (totals.get(o.unit) ?? 0) + o.value),
      );
  });
  return (
    <main className="home">
      <header>
        <Brand />
        <AccountMenu email={user.email} />
      </header>
      <div className="toolbar">
        <h2>
          {day === today
            ? "Today"
            : start.toLocaleDateString(undefined, {
                month: "long",
                day: "numeric",
              })}
        </h2>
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
      </div>
      {error && <div role="alert">{error}</div>}
      {entries && (
        <>
          <section className="stats">
            <div>
              <Clock3 />
              Time tracked
              <strong>
                {duration(entries.reduce((sum, e) => sum + elapsed(e), 0))}
              </strong>
            </div>
            <div>
              <Target />
              Results
              <strong>
                {Array.from(
                  totals,
                  ([k, v]) => v.toLocaleString() + " " + k,
                ).join(" · ") || "Unrecorded"}
              </strong>
            </div>
          </section>
          <div className="toolbar">
            <h3>Activities · {entries.length}</h3>
            {!editing && (
              <button className="primary" onClick={() => edit(true)}>
                <Plus size={18} /> Log activity
              </button>
            )}
          </div>
          {editing && (
            <Editor
              key={day}
              day={day}
              close={(saved) => {
                edit(false);
                if (saved) reload(version + 1);
              }}
            />
          )}
          {!entries.length && !editing && (
            <div className="card empty">No activities logged for this day.</div>
          )}
          {entries.map((e) => (
            <article className="card" key={e.id}>
              <small>
                {clock(e.start_at)} – {clock(e.end_at)} · {duration(elapsed(e))}{" "}
                this day
              </small>
              <h3>{e.title}</h3>
              {e.notes && <p>{e.notes}</p>}
              {e.outcomes.map((o) => o.value + " " + o.unit).join(" · ") ||
                "Results unrecorded"}
            </article>
          ))}
        </>
      )}
    </main>
  );
}
function App() {
  const [user, set] = useState<Session | null | undefined>();
  useEffect(() => {
    subscribe(set);
    authenticate().catch(() => set(null));
  }, []);
  return user === undefined ? null : user ? (
    <Today key={user.owner} user={user} />
  ) : (
    <Auth />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
