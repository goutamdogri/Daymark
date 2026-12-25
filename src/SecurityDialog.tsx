import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { ShieldCheck, X } from "lucide-react";
import { api, publish } from "./api";
import CodeInput from "./CodeInput";
import "./security.css";

type Challenge = { step: "password" | "current" | "new"; challenge: string };
export default function SecurityDialog({
  email,
  mode,
  close,
}: {
  email: string;
  mode: "email" | "password";
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState("");
  const [challenge, challengeSet] = useState<Challenge>();
  const [proof, setProof] = useState("");
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [seconds, count] = useState(0);
  const changingEmail = mode === "email";
  const finalCode = challenge?.step === "new";
  const title = changingEmail ? "Change email" : "Change password";
  const step = proof || finalCode ? 3 : challenge ? 2 : 1;
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => count(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  function restart() {
    challengeSet(undefined);
    setProof("");
    fail("");
  }
  async function run(body: object, address = target) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      const result = await api("account/security", {
        ...body,
        email: changingEmail ? address : undefined,
      });
      if (result.changed) {
        publish(null, {
          address: changingEmail ? address : email,
          message:
            (changingEmail ? "Email changed." : "Password changed.") +
            " All devices have been signed out. Sign in again." +
            (result.notified
              ? ""
              : " We couldn’t deliver every security notification."),
        });
      } else if (result.proof) {
        setProof(result.proof);
        challengeSet(undefined);
      } else {
        challengeSet(result);
        count(60);
      }
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (proof) {
      const newPassword = String(form.get("newPassword"));
      if (newPassword !== form.get("confirm"))
        return fail("The passwords don’t match.");
      void run({ action: "save", proof, newPassword });
    } else if (challenge)
      void run({ action: "verify", ...challenge, code: form.get("code") });
    else {
      const address = String(form.get("email") ?? "")
        .trim()
        .toLowerCase();
      if (changingEmail && address === email)
        return fail("Enter a different email address.");
      setTarget(address);
      void run(
        { action: "start", currentPassword: form.get("currentPassword") },
        address,
      );
    }
  }
  return (
    <dialog
      ref={dialog}
      className="security"
      aria-labelledby="security-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        className="card"
        key={challenge?.challenge ?? step}
        onSubmit={submit}
      >
        <div className="line">
          <span className="security-step">
            <ShieldCheck size={18} />
            Step {step} of 3
          </span>
          <button
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={close}
          >
            <X size={20} />
          </button>
        </div>
        <h2 id="security-title">{title}</h2>
        {challenge ? (
          <>
            <p>
              Enter the six-digit code sent to{" "}
              {finalCode ? "your new address" : "your current address"}{" "}
              <b>{finalCode ? target : email}</b>. It expires in 10 minutes.
            </p>
            <CodeInput />
            <div className="line">
              <button type="button" disabled={busy} onClick={restart}>
                Start again
              </button>
              <button
                type="button"
                disabled={busy || seconds > 0}
                onClick={() => run({ action: "resend", ...challenge })}
              >
                {seconds ? "Resend in " + seconds + "s" : "Resend code"}
              </button>
            </div>
          </>
        ) : proof ? (
          <>
            <p>Choose a new password with at least 12 characters.</p>
            <input type="hidden" autoComplete="username" value={email} />
            <label>
              New password
              <input
                autoFocus
                name="newPassword"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                required
              />
            </label>
            <label>
              Confirm new password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                required
              />
            </label>
            {error && (
              <button type="button" disabled={busy} onClick={restart}>
                Start again
              </button>
            )}
          </>
        ) : (
          <>
            <p>
              Confirm your password to receive a code at <b>{email}</b>.{" "}
              {changingEmail &&
                "Then verify your new address with a second code."}
            </p>
            <input type="hidden" autoComplete="username" value={email} />
            {changingEmail && (
              <label>
                New email address
                <input
                  name="email"
                  type="email"
                  autoFocus
                  required
                  maxLength={254}
                  defaultValue={target}
                  autoComplete="email"
                />
              </label>
            )}
            <label>
              Current password
              <input
                name="currentPassword"
                type="password"
                autoFocus={!changingEmail}
                required
                maxLength={256}
                autoComplete="current-password"
              />
            </label>
          </>
        )}
        {error && <div role="alert">{error}</div>}
        <small>Completing this change signs you out on all devices.</small>
        <div className="line">
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy
              ? "Please wait…"
              : proof
                ? "Save password"
                : finalCode
                  ? "Save email"
                  : challenge
                    ? "Verify code"
                    : "Send code"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
