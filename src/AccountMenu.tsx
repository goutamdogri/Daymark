import SecurityDialog from "./SecurityDialog";
import { KeyRound, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, MonitorSmartphone } from "lucide-react";
import { logout } from "./api";

export default function AccountMenu({ email }: { email: string }) {
  const [mode, select] = useState<"email" | "password">();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  async function signOut(all: boolean) {
    setBusy(true);
    try {
      await logout(all);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-out failed.");
      setBusy(false);
    }
  }
  return (
    <div
      className="account"
      ref={root}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        className="account-trigger"
        aria-label="Account"
        aria-expanded={open}
        aria-controls={open ? "account-options" : undefined}
        onClick={() => {
          setError("");
          setOpen(!open);
        }}
      >
        <span className="avatar">{Array.from(email)[0].toUpperCase()}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div id="account-options" className="account-panel">
          <div className="identity">
            <small>Signed in as</small>
            {email}
          </div>
          {(["password", "email"] as const).map((kind) => (
            <button
              key={kind}
              disabled={busy}
              onClick={() => {
                trigger.current?.focus();
                setOpen(false);
                select(kind);
              }}
            >
              {kind === "password" ? (
                <KeyRound size={18} />
              ) : (
                <Mail size={18} />
              )}
              Change {kind}
            </button>
          ))}
          <button disabled={busy} onClick={() => signOut(false)}>
            <LogOut size={18} />
            Sign out
          </button>
          <button disabled={busy} onClick={() => signOut(true)}>
            <MonitorSmartphone size={18} />
            Sign out everywhere
          </button>
          {error && <div role="alert">{error}</div>}
        </div>
      )}
      {mode && (
        <SecurityDialog
          mode={mode}
          email={email}
          close={() => select(undefined)}
        />
      )}
    </div>
  );
}
