import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="dialog-body">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

const symbol = (currency: string) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency, currencyDisplay: "narrowSymbol" })
    .formatToParts(0)
    .find((p) => p.type === "currency")!.value;

/** An amount you can type straight into the plan. Saves on Enter or when you leave it. */
export function MoneyInput({ value, currency, label, onSave, placeholder = "0" }: {
  value: number; currency: string; label: string; onSave: (n: number) => void; placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value ? value.toLocaleString("en-GB") : "");
  const commit = () => {
    if (draft === null) return;
    const n = Math.round(Number(draft.replace(",", ".")));
    if (Number.isFinite(n) && n >= 0 && n !== value) onSave(n);
    setDraft(null);
  };
  return (
    <span className="money-input">
      <span aria-hidden="true">{symbol(currency)}</span>
      <input
        inputMode="numeric"
        aria-label={label}
        placeholder={placeholder}
        value={shown}
        style={{ width: `${Math.max(shown.length, 3) + 0.5}ch` }}
        onFocus={(e) => {
          const el = e.target;
          const raw = value ? String(value) : "";
          // Swap "2,000" for "2000" and select it before any key can land.
          flushSync(() => setDraft(raw));
          el.select();
          // A mouse click places the caret after focus, so select once more.
          requestAnimationFrame(() => el.value === raw && el.select());
        }}
        onChange={(e) => /^\d{0,9}([.,]\d{0,2})?$/.test(e.target.value) && setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setDraft(null);
        }}
      />
    </span>
  );
}

const paths = {
  back: "M15 5l-7 7 7 7",
  plus: "M12 5v14M5 12h14",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  edit: "M4 20l1-4L16 5l3 3L8 19z",
  devices: "M3 5h13v9H3zM6 18h6M17 9h4v10h-4z",
  next: "M9 5l7 7-7 7",
};
export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
);
