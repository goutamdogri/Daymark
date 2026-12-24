import { useRef, useState } from "react";
export default function CodeInput() {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [digits, setDigits] = useState(Array<string>(6).fill(""));
  function focus(i: number) {
    refs.current[Math.min(5, Math.max(0, i))]?.focus();
  }
  function insert(index: number, value: string) {
    const numbers = value.replace(/\D/g, "").slice(0, 6);
    if (value && !numbers) return;
    const start = numbers.length === 6 ? 0 : index;
    const next = digits.slice();
    next.splice(start, numbers.length || 1, ...(numbers || [""]));
    setDigits(next.slice(0, 6));
    focus(start + numbers.length);
  }
  return (
    <fieldset className="otp">
      <legend>Verification code</legend>
      <input type="hidden" name="code" value={digits.join("")} />
      <div>
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            value={digit}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            aria-label={`Digit ${i + 1} of 6`}
            required
            pattern="[0-9]"
            autoFocus={!i}
            onFocus={(e) => e.target.select()}
            onClick={(e) => e.currentTarget.select()}
            onChange={(e) => insert(i, e.target.value)}
            onPaste={(e) => {
              e.preventDefault();
              insert(i, e.clipboardData.getData("text"));
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !digit && i > 0) {
                e.preventDefault();
                insert(i - 1, "");
              }
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                focus(i + (e.key === "ArrowRight" ? 1 : -1));
              }
              if (/^\d$/.test(e.key) && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                insert(i, e.key);
              }
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}
