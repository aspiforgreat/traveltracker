import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { money, parseAmount } from "./model";

const ICONS = {
  trips: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  plan: "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6",
  spending: "M3 7h18v11H3zM3 11h18M7 15h3",
  plus: "M12 5v14M5 12h14",
  back: "m15 5-7 7 7 7",
  more: "M6 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM20 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  edit: "M4 20l1-4L16 5l3 3L8 19z",
  copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  move: "M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4",
  search: "M11 17.500a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM16 16l4.500 4.500",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3.500V7M16 3.500V7",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  travel: "M3 12h18M15 6l6 6-6 6",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  home: "M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z",
  split: "M12 20v-7L5 6M12 13l7-7M5 11V6h5M19 11V6h-5",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400",
  moon: "M20 14A8.500 8.500 0 0 1 10 4a8.500 8.500 0 1 0 10 10Z",
  auto: "M4 5h16v11H4zM9 20h6M12 16v4",
};
export type IconName = keyof typeof ICONS;
export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" className="lg-icon" aria-hidden="true"><path d={ICONS[name]} /></svg>
);

/** Listen for the library's own events, which React has no props for. */
export function useGlassEvent<T = unknown>(ref: RefObject<HTMLElement | null>, name: string, handler: (e: CustomEvent<T>) => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const el = ref.current;
    const listen = (e: Event) => latest.current(e as CustomEvent<T>);
    el?.addEventListener(name, listen);
    return () => el?.removeEventListener(name, listen);
  }, [ref, name]);
}

/** An id that is also safe in a CSS selector. */
export const useSafeId = () => `x${useId().replace(/[^a-z0-9]/gi, "")}`;

/**
 * A Sheet that is open for as long as it is rendered. With onSubmit it is a
 * form: return false to keep it open.
 */
export function Sheet({ title, onClose, onSubmit, children, foot, small }: {
  title: string; onClose: () => void; children: ReactNode; foot: ReactNode; small?: boolean;
  onSubmit?: (get: (name: string) => string) => boolean | void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useSafeId();
  useEffect(() => {
    const el = ref.current!;
    if (el.open) return;
    if (window.LiquidGlass) void window.LiquidGlass.open(el);
    else el.showModal();
  }, []);
  const unsaved = useRef(false);
  const close = () => (window.LiquidGlass ? window.LiquidGlass.close(ref.current!) : ref.current!.close());
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (onSubmit?.((name) => String(data.get(name) ?? "").trim()) === false) return;
    close();
  };
  const inside = (
    <>
      <span className="lg-grab" />
      <div className="lg-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="lg-close" aria-label="Close" data-close="" />
      </div>
      <div className="lg-body sheet-body">{children}</div>
      <div className="lg-foot">{foot}</div>
    </>
  );
  return (
    <dialog ref={ref} className={`lg-sheet${small ? " is-small" : ""}`} aria-labelledby={id}
      onClose={(e) => e.target === ref.current && onClose()}
      // The buttons in the footer say what they do. Anything else may be a slip.
      onClickCapture={(e) => { if ((e.target as Element).closest(".lg-foot [data-close]")) unsaved.current = false; }}
      onCancel={(e) => {
        if (e.target !== ref.current || !unsaved.current || !window.LiquidGlass) return;
        e.preventDefault();
        void window.LiquidGlass.confirm({ title: "Discard what you typed?", action: "Discard", cancel: "Keep editing", danger: true }).then((yes) => {
          if (yes) { unsaved.current = false; close(); }
        });
      }}>
      {onSubmit ? <form onSubmit={submit} onInput={() => { unsaved.current = true; }}>{inside}</form> : inside}
    </dialog>
  );
}

export const SaveFoot = ({ save }: { save: string }) => (
  <>
    <button type="button" className="lg-button" data-close="">Cancel</button>
    <button className="lg-button is-primary">{save}</button>
  </>
);

export function Field({ label, hint, scrub, children }: {
  label: string; hint?: ReactNode; scrub?: boolean; children: (id: string) => ReactNode;
}) {
  const id = useSafeId();
  return (
    <div className="lg-field">
      <label className="lg-label" htmlFor={id} data-scrub={scrub ? "" : undefined}>{label}</label>
      {children(id)}
      {hint && <p className="lg-hint">{hint}</p>}
    </div>
  );
}

/** An amount typed straight into the plan. Saves on Enter or when you leave it. */
export function MoneyInput({ value, currency, label, onSave }: {
  value: number; currency: string; label: string; onSave: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = draft.trim() === "" ? 0 : parseAmount(draft);
    if (n !== null && Math.round(n) !== value) onSave(Math.round(n));
    setDraft(null);
  };
  return (
    <input
      className="lg-input lg-num amount"
      inputMode="numeric"
      aria-label={label}
      value={draft ?? money(value, currency)}
      onFocus={(e) => {
        const el = e.target;
        const raw = value ? String(value) : "";
        // Swap "€2,000" for "2000" and select it before any key can land.
        flushSync(() => setDraft(raw));
        el.select();
        // A mouse click places the caret after focus, so select once more.
        requestAnimationFrame(() => el.value === raw && el.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") { e.preventDefault(); setDraft(null); }
      }}
    />
  );
}

/** A number field whose label can be dragged. Saves when the drag or edit ends. */
export function ScrubField({ label, value, onSave }: { label: string; value: number; onSave: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useGlassEvent(ref, "change", () => {
    const n = Math.round(Number(ref.current!.value));
    if (ref.current!.value !== "" && Number.isFinite(n) && n >= 0 && n !== value) onSave(n);
    setDraft(null);
  });
  return (
    <Field label={label} scrub>
      {(id) => (
        <input ref={ref} id={id} className="lg-input lg-num" type="number" inputMode="numeric" min={0} step={10}
          value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={() => setDraft(null)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      )}
    </Field>
  );
}

/** A number that turns over when it changes. The library owns what's inside. */
export const Roll = ({ value, className = "" }: { value: string; className?: string }) => (
  <b className={`lg-roll ${className}`} data-value={value} />
);

export function Menu({ label, children, tool }: { label: string; children: ReactNode; tool?: boolean }) {
  const id = useSafeId();
  return (
    <>
      <button type="button" className={tool ? "lg-tool" : "lg-button is-icon is-quiet"} aria-label={label} data-menu={`#${id}`} aria-haspopup="true">
        <Icon name="more" />
      </button>
      <div className="lg-menu" id={id} popover="auto">{children}</div>
    </>
  );
}

/** Plan against spending: the track is the plan, the fill is what's gone. */
export function Meter({ name, tone, planned, spent, currency, max }: {
  name: string; tone?: string; planned: number; spent?: number; currency: string; max: number;
}) {
  const over = spent !== undefined && spent > planned;
  const width = (n: number) => `${(n / max) * 100}%`;
  return (
    <li className="meter">
      <span className="lg-tag" data-tone={tone}>{name}</span>
      <span className={`lg-end${over ? " is-over" : ""}`}>
        {spent === undefined ? money(planned, currency) : `${money(Math.round(spent * 100) / 100, currency)} of ${money(planned, currency)}`}
      </span>
      <span className="meter-track" data-tone={tone} aria-hidden="true">
        <i className={spent === undefined ? "is-full" : ""} style={{ width: width(planned) }} />
        {spent !== undefined && <i className="is-full" style={{ width: width(spent) }} />}
      </span>
    </li>
  );
}

export function download(name: string, text: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
