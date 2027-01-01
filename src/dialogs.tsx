import { useRef, useState } from "react";
import qrcode from "qrcode-generator";
import type { Expense, Stop, Trip } from "../shared/types";
import { CATEGORY_IDEAS, categoryTone, CURRENCIES, money, newStop, newTrip, STOP_TONES, today, uid } from "./model";
import { linkUrl, notify, restore, saveTrip, useStore } from "./store";
import { Field, Icon, SaveFoot, Sheet, type IconName } from "./ui";

const number = (text: string) => Math.max(0, Number(text) || 0);

function DateRange({ start, end, min, max }: { start: string; end: string; min?: string; max?: string }) {
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);
  return (
    <div className="pair">
      <Field label="From">
        {(id) => <input id={id} className="lg-input" type="date" name="startDate" value={from} min={min || undefined} max={max || undefined}
          onChange={(e) => { setFrom(e.target.value); if (to && e.target.value > to) setTo(e.target.value); }} />}
      </Field>
      <Field label="To">
        {(id) => <input id={id} className="lg-input" type="date" name="endDate" value={to} min={from || min || undefined} max={max || undefined}
          onChange={(e) => setTo(e.target.value)} />}
      </Field>
    </div>
  );
}

export function TripDialog({ trip, onClose }: { trip?: Trip; onClose: () => void }) {
  const { doc } = useStore();
  const currency = trip?.currency ?? doc.trips.filter((t) => !t.deleted).at(-1)?.currency ?? "EUR";
  return (
    <Sheet title={trip ? "Edit trip" : "New trip"} onClose={onClose} foot={<SaveFoot save={trip ? "Save trip" : "Create trip"} />}
      onSubmit={(get) => {
        const fields = {
          name: get("name"), description: get("description"), startDate: get("startDate"), endDate: get("endDate"),
          budget: Math.round(number(get("budget"))), currency: get("currency"),
        };
        const saved = trip ? { ...trip, ...fields } : newTrip(fields);
        saveTrip(saved);
        if (!trip) location.hash = `#/trip/${saved.id}`;
      }}>
      <Field label="Name">
        {(id) => <input id={id} className="lg-input" name="name" required maxLength={120} defaultValue={trip?.name} placeholder="Summer in Portugal" autoFocus />}
      </Field>
      <div className="pair">
        <Field label="Budget goal" scrub>
          {(id) => <input id={id} className="lg-input lg-num" name="budget" type="number" min="0" step="1" inputMode="numeric" required defaultValue={trip?.budget} />}
        </Field>
        <Field label="Currency">
          {(id) => (
            <select id={id} className="lg-select" name="currency" defaultValue={currency}>
              {[...new Set([currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
        </Field>
      </div>
      <DateRange start={trip?.startDate ?? ""} end={trip?.endDate ?? ""} />
      <Field label="Notes">
        {(id) => <textarea id={id} className="lg-textarea" name="description" maxLength={1500} defaultValue={trip?.description} />}
      </Field>
    </Sheet>
  );
}

export function StopDialog({ stop, tone: startTone, bounds, spare, currency, onSave, onClose }: {
  stop?: Stop; tone: string; bounds: { startDate: string; endDate: string }; spare: number; currency: string;
  onSave: (stop: Stop) => void; onClose: () => void;
}) {
  const [tone, setTone] = useState(startTone);
  return (
    <Sheet title={stop ? "Edit stop" : "Add a stop"} onClose={onClose} foot={<SaveFoot save={stop ? "Save stop" : "Add stop"} />}
      onSubmit={(get) => {
        const fields = { name: get("name"), amount: Math.round(number(get("amount"))), startDate: get("startDate"), endDate: get("endDate"), tone };
        onSave(stop ? { ...stop, ...fields } : newStop(fields));
      }}>
      <Field label="Place" hint="Name a country, or “Kyoto, Japan”, to get its flag.">
        {(id) => <input id={id} className="lg-input" name="name" required maxLength={120} defaultValue={stop?.name} autoFocus />}
      </Field>
      <Field label={`Budget in ${currency}`} scrub hint={!stop && spare > 0 ? `${money(spare, currency)} is still unplanned.` : undefined}>
        {(id) => <input id={id} className="lg-input lg-num" name="amount" type="number" min="0" step="1" inputMode="numeric" required defaultValue={stop?.amount} />}
      </Field>
      <DateRange start={stop?.startDate ?? ""} end={stop?.endDate ?? ""} min={bounds.startDate} max={bounds.endDate} />
      <div className="lg-field">
        <span className="lg-label">Color</span>
        <div className="lg-swatches" role="group" aria-label="Color">
          {STOP_TONES.map((t) => (
            <button key={t} type="button" aria-label={t} aria-pressed={t === tone} onClick={() => setTone(t)}
              style={{ "--swatch": `var(--lg-tone-${t})` } as React.CSSProperties} />
          ))}
        </div>
      </div>
    </Sheet>
  );
}

export function MoveMoneyDialog({ stops, from, to, currency, onMove, onClose }: {
  stops: Stop[]; from?: string; to?: string; currency: string;
  onMove: (from: string, to: string, amount: number) => void; onClose: () => void;
}) {
  const [source, setSource] = useState(from ?? stops[0].id);
  const [target, setTarget] = useState(to ?? stops.find((s) => s.id !== source)!.id);
  const available = stops.find((s) => s.id === source)!.amount;
  const [amount, setAmount] = useState(String(Math.round(available / 4)));
  const options = (skip?: string) =>
    stops.filter((s) => s.id !== skip).map((s) => <option key={s.id} value={s.id}>{s.name} ({money(s.amount, currency)})</option>);
  return (
    <Sheet title="Move money" onClose={onClose} foot={<SaveFoot save="Move money" />}
      onSubmit={() => onMove(source, target, Math.round(number(amount)))}>
      <Field label="From">
        {(id) => (
          <select id={id} className="lg-select" value={source} onChange={(e) => {
            const next = stops.find((s) => s.id === e.target.value)!;
            setSource(next.id);
            setAmount(String(Math.min(number(amount), next.amount)));
            if (next.id === target) setTarget(stops.find((s) => s.id !== next.id)!.id);
          }}>{options()}</select>
        )}
      </Field>
      <Field label="To">
        {(id) => <select id={id} className="lg-select" value={target} onChange={(e) => setTarget(e.target.value)}>{options(source)}</select>}
      </Field>
      <Field label={`Amount in ${currency}`} scrub hint={`Up to ${money(available, currency)}`}>
        {(id) => <input id={id} className="lg-input lg-num" name="amount" type="number" min="1" max={available} step="1" inputMode="numeric" required
          value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      <div className="lg-range">
        <input type="range" min={0} max={available} step={1} value={number(amount)} aria-label="Amount to move" onChange={(e) => setAmount(e.target.value)} />
      </div>
    </Sheet>
  );
}

export function ExpenseDialog({ trip, expense, categories, onSave, onDelete, onClose }: {
  trip: Trip; expense?: Expense; categories: string[]; onSave: (e: Expense) => void; onDelete: (e: Expense) => void; onClose: () => void;
}) {
  const date = expense?.date ?? today();
  const here = trip.stops.find((s) => s.startDate && s.startDate <= date && date <= s.endDate);
  const last = trip.expenses.filter((e) => !e.deleted).at(-1);
  const names = [...new Set([...categories, ...CATEGORY_IDEAS, "Other", ...(expense ? [expense.category] : [])])];
  const [category, setCategory] = useState(expense?.category ?? last?.category ?? names[0]);
  return (
    <Sheet title={expense ? "Edit expense" : "Add an expense"} onClose={onClose}
      foot={<>
        {expense && <button type="button" className="lg-button is-danger" data-close="" onClick={() => onDelete(expense)}>Delete expense</button>}
        <SaveFoot save={expense ? "Save expense" : "Add expense"} />
      </>}
      onSubmit={(get) => onSave({
        id: expense?.id ?? uid(), amount: Math.round(number(get("amount")) * 100) / 100, note: get("note"),
        category, stopId: get("stopId"), date: get("date"), updatedAt: Date.now(),
      })}>
      <div className="pair">
        <Field label={`Amount in ${trip.currency}`}>
          {(id) => <input id={id} className="lg-input lg-num" name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required autoFocus defaultValue={expense?.amount} />}
        </Field>
        <Field label="Date">{(id) => <input id={id} className="lg-input" name="date" type="date" required defaultValue={date} />}</Field>
      </div>
      <Field label="What for">
        {(id) => <input id={id} className="lg-input" name="note" maxLength={200} defaultValue={expense?.note} placeholder="Ramen in Shinjuku" />}
      </Field>
      <div className="lg-field">
        <span className="lg-label">Category</span>
        <div className="lg-row" role="group" aria-label="Category">
          {names.map((c) => (
            <button key={c} type="button" className="lg-chip" data-tone={categoryTone(c)} aria-pressed={c === category} onClick={() => setCategory(c)}>{c}</button>
          ))}
        </div>
      </div>
      <Field label="Stop">
        {(id) => (
          <select id={id} className="lg-select" name="stopId" defaultValue={expense?.stopId ?? here?.id ?? ""}>
            <option value="">Whole trip</option>
            {trip.stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </Field>
    </Sheet>
  );
}

interface Look { theme?: "auto" | "light" | "dark"; accent?: string }
const ACCENTS = { teal: "#1f7f7a", amber: "#f2a93b", pink: "#db2777", copper: "#d4a373" };
function readLook(): Look {
  try { return JSON.parse(localStorage.getItem("travel.look") ?? "{}") ?? {}; } catch { return {}; }
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { doc } = useStore();
  const [look, setLook] = useState(readLook);
  const [sound, setSound] = useState(() => window.LiquidGlass?.sound.on ?? false);
  const copy = useRef<HTMLButtonElement>(null);
  const change = (next: Look) => {
    try { localStorage.setItem("travel.look", JSON.stringify(next)); } catch { /* lasts until reload */ }
    setLook(next);
    window.applyLook();
  };
  const url = linkUrl();
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount();
  let path = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  const themes: [NonNullable<Look["theme"]>, string, IconName][] = [["auto", "Auto", "auto"], ["light", "Light", "sun"], ["dark", "Dark", "moon"]];

  return (
    <Sheet title="Settings" onClose={onClose} foot={<button type="button" className="lg-button" data-close="">Done</button>}>
      <section className="sheet-part">
        <h3>Use on your other devices</h3>
        <p>Scan this on your phone, or open the link on another computer. Both show the same trips from then on.</p>
        <svg className="qr" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label="QR code of your private link"><path d={path} /></svg>
        <button ref={copy} type="button" className="lg-button is-primary lg-act copy" onClick={() => {
          const write = () => navigator.clipboard.writeText(url);
          const done = window.LiquidGlass && copy.current ? window.LiquidGlass.act(copy.current, write) : write();
          done.then(() => notify("Private link copied"), () => prompt("Copy this link", url));
        }}>Copy private link</button>
        <p className="lg-hint">Anyone with this link can see and change your trips. Keep a copy: it is also the way back in if this browser's data is cleared.</p>
      </section>
      <section className="sheet-part">
        <h3>Look and sound</h3>
        <div className="lg-segmented" role="group" aria-label="Theme">
          {themes.map(([value, name, icon]) => (
            <button key={value} type="button" aria-pressed={(look.theme ?? "auto") === value} onClick={() => change({ ...look, theme: value })}><Icon name={icon} /> {name}</button>
          ))}
        </div>
        <div className="lg-row">
          <span className="lg-label">Accent</span>
          <div className="lg-swatches" role="group" aria-label="Accent">
            {Object.entries(ACCENTS).map(([name, color]) => (
              <button key={name} type="button" aria-label={name} aria-pressed={(look.accent ?? "teal") === name}
                style={{ "--swatch": color } as React.CSSProperties} onClick={() => change({ ...look, accent: name })} />
            ))}
          </div>
        </div>
        <label className="lg-row">
          <input type="checkbox" role="switch" className="lg-switch is-liquid" checked={sound}
            onChange={(e) => { setSound(e.target.checked); if (window.LiquidGlass) window.LiquidGlass.sound.on = e.target.checked; }} />
          Sounds
        </label>
      </section>
      <section className="sheet-part">
        <h3>Backup</h3>
        <div className="lg-row">
          <button type="button" className="lg-button" onClick={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }));
            a.download = `travel-budget-${today()}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }}>Download backup</button>
          <label className="lg-button file">
            Restore backup
            <input type="file" accept="application/json,.json" className="lg-hidden" onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              notify(restore(await file.text()) ? "Backup restored" : "That file isn't a travel budget backup. Pick the .json file you downloaded here.");
              e.target.value = "";
            }} />
          </label>
        </div>
      </section>
    </Sheet>
  );
}
