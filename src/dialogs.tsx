import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import type { Expense, Stop, Trip } from "../shared/types";
import { RangePicker } from "./Calendar";
import { CATEGORY_IDEAS, categoryTone, CURRENCIES, flatStops, money, newStop, newTrip, STOP_TONES, today, uid } from "./model";
import { loadRates } from "./rates";
import { linkUrl, notify, restore, saveTrip, stamp, useStore } from "./store";
import { download, Field, Icon, SaveFoot, Sheet, type IconName } from "./ui";

const number = (text: string) => Math.max(0, Number(text) || 0);

/** The range picker as part of a form. */
function DateRange({ start, end, ...rest }: {
  start: string; end: string; openAt?: string; stops?: Stop[]; bounds?: { startDate: string; endDate: string };
}) {
  const [range, setRange] = useState({ start, end });
  const field = useRef<HTMLInputElement>(null);
  const changed = useRef(false);
  // Tell the sheet that something was changed, as typing would.
  useEffect(() => { if (changed.current) field.current?.dispatchEvent(new Event("input", { bubbles: true })); }, [range]);
  return (
    <>
      <input ref={field} type="hidden" name="startDate" value={range.start} />
      <input type="hidden" name="endDate" value={range.end || range.start} />
      <RangePicker {...rest} start={range.start} end={range.end} onChange={(from, to) => { changed.current = true; setRange({ start: from, end: to }); }} />
    </>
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
        <Field label="Currency" hint={trip ? "Changing it relabels amounts, it doesn't convert them." : undefined}>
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

export function StopDialog({ stop, tone: startTone, bounds, others, openAt, dates, spare, currency, onSave, onClose }: {
  stop?: Stop; tone: string; bounds: { startDate: string; endDate: string }; spare: number; currency: string;
  /** The stops beside this one, marked on the calendar. */
  others?: Stop[]; openAt?: string; dates?: { startDate: string; endDate: string };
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
      <DateRange start={stop?.startDate ?? dates?.startDate ?? ""} end={stop?.endDate ?? dates?.endDate ?? ""} openAt={openAt} stops={others} bounds={bounds} />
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

export function ExpenseDialog({ trip, stopId, expense, categories, onSave, onDelete, onClose }: {
  trip: Trip; stopId?: string; expense?: Expense; categories: string[]; onSave: (e: Expense) => void; onDelete: (e: Expense) => void; onClose: () => void;
}) {
  const date = expense?.date ?? today();
  const here = trip.stops.find((s) => s.startDate && s.startDate <= date && date <= s.endDate);
  const last = trip.expenses.filter((e) => !e.deleted).at(-1);
  const names = [...new Set([...categories, ...CATEGORY_IDEAS, "Other", ...(expense ? [expense.category] : [])])];
  const [category, setCategory] = useState(expense?.category ?? last?.category ?? names[0]);
  const [amount, setAmount] = useState(String(expense?.paid?.amount ?? expense?.amount ?? ""));
  // The next coffee is usually paid like the last one.
  const [currency, setCurrency] = useState(expense ? expense.paid?.currency ?? trip.currency : last?.paid?.currency ?? trip.currency);
  const [rate, setRate] = useState(String(expense?.paid?.rate ?? ""));
  const [noRate, setNoRate] = useState(false);
  const foreign = currency !== trip.currency;
  useEffect(() => {
    if (!foreign || rate) return;
    let gone = false;
    void loadRates(trip.currency).then((rates) => {
      if (gone) return;
      if (rates?.[currency]) setRate(String(Number(rates[currency].toPrecision(6))));
      else setNoRate(true);
    });
    return () => { gone = true; };
  }, [currency]);
  const paid = number(amount);
  const converted = foreign ? (number(rate) > 0 ? Math.round((paid / number(rate)) * 100) / 100 : 0) : Math.round(paid * 100) / 100;
  return (
    <Sheet title={expense ? "Edit expense" : "Add an expense"} onClose={onClose}
      foot={<>
        {expense && <button type="button" className="lg-button is-danger" data-close="" onClick={() => onDelete(expense)}>Delete expense</button>}
        <SaveFoot save={expense ? "Save expense" : "Add expense"} />
      </>}
      onSubmit={(get) => onSave({
        id: expense?.id ?? uid(), amount: converted, note: get("note"),
        paid: foreign ? { amount: paid, currency, rate: number(rate) } : undefined,
        category, stopId: get("stopId"), date: get("date"), updatedAt: stamp(expense?.updatedAt),
      })}>
      <div className="pair">
        <Field label="Amount">
          {(id) => <input id={id} className="lg-input lg-num" name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required autoFocus
            value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="Paid in">
          {(id) => (
            <select id={id} className="lg-select" value={currency} onChange={(e) => { setCurrency(e.target.value); setRate(""); setNoRate(false); }}>
              {[...new Set([trip.currency, currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
        </Field>
      </div>
      {foreign && (
        <Field label={`${currency} for 1 ${trip.currency}`} hint={<>
          {converted > 0 && <b>{money(converted, trip.currency)}. </b>}
          {noRate ? "No rate found. Type the one you got." : <>Change it if your bank gave you another rate. <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates By Exchange Rate API</a></>}
        </>}>
          {(id) => <input id={id} className="lg-input lg-num" type="number" min="0.000001" step="any" inputMode="decimal" required value={rate} onChange={(e) => setRate(e.target.value)} />}
        </Field>
      )}
      <Field label="Date">{(id) => <input id={id} className="lg-input" name="date" type="date" required defaultValue={date} />}</Field>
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
          <select id={id} className="lg-select" name="stopId" defaultValue={expense?.stopId ?? stopId ?? here?.id ?? ""}>
            <option value="">Whole trip</option>
            {flatStops(trip.stops).map(({ stop: s, depth }) => <option key={s.id} value={s.id}>{"\u2003".repeat(depth)}{s.name}</option>)}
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
        {/* An app on the home screen has no address bar to open a link in. */}
        <form className="lg-row" onSubmit={(e) => {
          e.preventDefault();
          const other = String(new FormData(e.currentTarget).get("link")).match(/[a-z2-9]{26}/)?.[0];
          if (!other) return notify("That isn't a private link. Copy it from Settings on your other device.");
          onClose();
          location.hash = `#/link/${other}`;
        }}>
          <input className="lg-input paste" name="link" aria-label="Private link from another device" placeholder="Paste a link from another device" autoComplete="off" />
          <button type="submit" className="lg-button">Link</button>
        </form>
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
            download(`travel-budget-${today()}.json`, JSON.stringify(doc, null, 2), "application/json");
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
