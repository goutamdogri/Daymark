import type { SecurityNotice } from "./api";
import Today from "./Today";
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
} from "lucide-react";
import Scene from "./Scene";
import { request, publish, authenticate, subscribe, type Session } from "./api";
import "./style.css";
import "./dark.css";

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
function Auth({ initial }: { initial?: SecurityNotice }) {
  const [mode, setMode] = useState<keyof typeof titles>("login");
  const [suggestion, suggest] = useState<"login" | "register" | null>(null);
  const [address, setAddress] = useState(initial?.address ?? "");
  const [challenge, setChallenge] = useState("");
  const [proof, setProof] = useState("");
  const [seconds, count] = useState(0);
  const [visible, show] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [notice, say] = useState(initial?.message ?? "");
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

function App() {
  const [notice, notify] = useState<SecurityNotice>();
  const [user, set] = useState<Session | null | undefined>();
  const [unavailable, showRetry] = useState(false);
  function reconnect() {
    showRetry(false);
    authenticate().catch(() => showRetry(true));
  }
  useEffect(() => {
    subscribe((user, notice) => {
      notify(notice);
      set(user);
    });
    reconnect();
  }, []);
  if (user === undefined)
    return (
      <main className="home">
        <Brand />
        {unavailable ? (
          <section className="card">
            <h2>Unable to connect</h2>
            <p>Check your connection and try again.</p>
            <button className="primary" onClick={reconnect}>
              Try again
            </button>
          </section>
        ) : (
          <p role="status">Checking your session…</p>
        )}
      </main>
    );
  return user ? (
    <Today key={user.owner} user={user} brand={<Brand />} />
  ) : (
    <Auth initial={notice} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
