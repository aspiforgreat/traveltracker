import { useState, type FormEvent } from "react";
import qrcode from "qrcode-generator";
import type { Expense, Stop, Trip } from "../shared/types";
import { CATEGORY_IDEAS, CURRENCIES, money, newStop, newTrip, today, uid } from "./model";
import { linkUrl, notify, restore, saveTrip, useStore } from "./store";
import { Dialog, Field } from "./ui";

const submit = (fn: (data: (name: string) => string) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  fn((name) => String(data.get(name) ?? "").trim());
};
const number = (text: string) => Math.max(0, Number(text) || 0);

function Actions({ save, onClose }: { save: string; onClose: () => void }) {
  return (
    <div className="actions">
      <button type="button" className="quiet" onClick={onClose}>Cancel</button>
      <button className="primary">{save}</button>
    </div>
  );
}

function DateRange({ start, end, min, max }: { start: string; end: string; min?: string; max?: string }) {
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);
  return (
    <div className="pair">
      <Field label="From">
        <input type="date" name="startDate" value={from} min={min || undefined} max={max || undefined}
          onChange={(e) => { setFrom(e.target.value); if (to && e.target.value > to) setTo(e.target.value); }} />
      </Field>
      <Field label="To">
        <input type="date" name="endDate" value={to} min={from || min || undefined} max={max || undefined} onChange={(e) => setTo(e.target.value)} />
      </Field>
    </div>
  );
}

export function TripDialog({ trip, onClose }: { trip?: Trip; onClose: () => void }) {
  const { doc } = useStore();
  const currency = trip?.currency ?? doc.trips.filter((t) => !t.deleted).at(-1)?.currency ?? "EUR";
  return (
    <Dialog title={trip ? "Edit trip" : "New trip"} onClose={onClose}>
      <form onSubmit={submit((get) => {
        const fields = {
          name: get("name"), description: get("description"), startDate: get("startDate"), endDate: get("endDate"),
          budget: Math.round(number(get("budget"))), currency: get("currency"),
        };
        const saved = trip ? { ...trip, ...fields } : newTrip(fields);
        saveTrip(saved);
        onClose();
        if (!trip) location.hash = `#/trip/${saved.id}`;
      })}>
        <Field label="Name"><input name="name" required maxLength={120} defaultValue={trip?.name} placeholder="Summer in Portugal" autoFocus /></Field>
        <div className="pair">
          <Field label="Budget goal"><input name="budget" type="number" min="0" step="1" inputMode="numeric" required defaultValue={trip?.budget} /></Field>
          <Field label="Currency">
            <select name="currency" defaultValue={currency}>
              {[...new Set([currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <DateRange start={trip?.startDate ?? ""} end={trip?.endDate ?? ""} />
        <Field label="Notes"><textarea name="description" rows={2} maxLength={1500} defaultValue={trip?.description} /></Field>
        <Actions save={trip ? "Save trip" : "Create trip"} onClose={onClose} />
      </form>
    </Dialog>
  );
}

export function StopDialog({ stop, bounds, spare, currency, onSave, onClose }: {
  stop?: Stop; bounds: { startDate: string; endDate: string }; spare: number; currency: string;
  onSave: (stop: Stop) => void; onClose: () => void;
}) {
  return (
    <Dialog title={stop ? "Edit stop" : "Add a stop"} onClose={onClose}>
      <form onSubmit={submit((get) => {
        const fields = { name: get("name"), amount: Math.round(number(get("amount"))), startDate: get("startDate"), endDate: get("endDate") };
        onSave(stop ? { ...stop, ...fields } : newStop(fields));
        onClose();
      })}>
        <Field label="Place" hint="Name a country, or “Kyoto, Japan”, to get its flag.">
          <input name="name" required maxLength={120} defaultValue={stop?.name} autoFocus />
        </Field>
        <Field label={`Budget in ${currency}`} hint={!stop && spare > 0 ? `${money(spare, currency)} is still unallocated.` : undefined}>
          <input name="amount" type="number" min="0" step="1" inputMode="numeric" required defaultValue={stop?.amount} />
        </Field>
        <DateRange start={stop?.startDate ?? ""} end={stop?.endDate ?? ""} min={bounds.startDate} max={bounds.endDate} />
        <Actions save={stop ? "Save stop" : "Add stop"} onClose={onClose} />
      </form>
    </Dialog>
  );
}

export function MoveMoneyDialog({ stops, from, to, currency, onMove, onClose }: {
  stops: Stop[]; from?: string; to?: string; currency: string;
  onMove: (from: string, to: string, amount: number) => void; onClose: () => void;
}) {
  const [source, setSource] = useState(from ?? stops[0].id);
  const [target, setTarget] = useState(to ?? stops.find((s) => s.id !== source)!.id);
  const available = stops.find((s) => s.id === source)!.amount;
  const options = (skip?: string) =>
    stops.filter((s) => s.id !== skip).map((s) => <option key={s.id} value={s.id}>{s.name} ({money(s.amount, currency)})</option>);
  return (
    <Dialog title="Move money" onClose={onClose}>
      <form onSubmit={submit((get) => { onMove(source, target, Math.round(number(get("amount")))); onClose(); })}>
        <Field label="From">
          <select value={source} onChange={(e) => {
            setSource(e.target.value);
            if (e.target.value === target) setTarget(stops.find((s) => s.id !== e.target.value)!.id);
          }}>{options()}</select>
        </Field>
        <Field label="To"><select value={target} onChange={(e) => setTarget(e.target.value)}>{options(source)}</select></Field>
        <Field label={`Amount in ${currency}`} hint={`Up to ${money(available, currency)}`}>
          <input name="amount" type="number" min="1" max={available} step="1" inputMode="numeric" required autoFocus />
        </Field>
        <Actions save="Move money" onClose={onClose} />
      </form>
    </Dialog>
  );
}

export function ExpenseDialog({ trip, expense, categories, onSave, onClose }: {
  trip: Trip; expense?: Expense; categories: string[]; onSave: (e: Expense) => void; onClose: () => void;
}) {
  const date = expense?.date ?? today();
  const here = trip.stops.find((s) => s.startDate && s.startDate <= date && date <= s.endDate);
  const last = trip.expenses.filter((e) => !e.deleted).at(-1);
  return (
    <Dialog title={expense ? "Edit expense" : "Add an expense"} onClose={onClose}>
      <form onSubmit={submit((get) => {
        onSave({
          id: expense?.id ?? uid(), amount: Math.round(number(get("amount")) * 100) / 100, note: get("note"),
          category: get("category"), stopId: get("stopId"), date: get("date"), updatedAt: Date.now(),
        });
        onClose();
      })}>
        <div className="pair">
          <Field label={`Amount in ${trip.currency}`}>
            <input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required autoFocus defaultValue={expense?.amount} />
          </Field>
          <Field label="Date"><input name="date" type="date" required defaultValue={date} /></Field>
        </div>
        <Field label="What for"><input name="note" maxLength={200} defaultValue={expense?.note} placeholder="Ramen in Shinjuku" /></Field>
        <div className="pair">
          <Field label="Category">
            <select name="category" defaultValue={expense?.category ?? last?.category ?? categories[0]}>
              {[...new Set([...categories, ...CATEGORY_IDEAS, "Other", ...(expense ? [expense.category] : [])])].map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Stop">
            <select name="stopId" defaultValue={expense?.stopId ?? here?.id ?? ""}>
              <option value="">Whole trip</option>
              {trip.stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        </div>
        <Actions save={expense ? "Save expense" : "Add expense"} onClose={onClose} />
      </form>
    </Dialog>
  );
}

export function DevicesDialog({ onClose }: { onClose: () => void }) {
  const { doc } = useStore();
  const url = linkUrl();
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount();
  let path = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return (
    <Dialog title="Your devices" onClose={onClose}>
      <p>Scan this on your phone, or open the link on another computer. Both will show the same trips from then on.</p>
      <svg className="qr" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label="QR code of your private link"><path d={path} /></svg>
      <button className="primary wide" onClick={() => navigator.clipboard.writeText(url).then(
        () => notify("Link copied"),
        () => prompt("Copy this link", url),
      )}>Copy private link</button>
      <p className="hint">Anyone with this link can see and change your trips. Keep a copy: it's also the way back in if this browser's data is cleared.</p>
      <h3>Backup</h3>
      <div className="row">
        <button onClick={() => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }));
          a.download = `travel-budget-${today()}.json`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }}>Download backup</button>
        <label className="button">
          Restore backup
          <input type="file" accept="application/json,.json" className="sr" onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const ok = restore(await file.text());
            notify(ok ? "Backup restored" : "That file isn't a travel budget backup. Pick the .json file you downloaded here.");
            if (ok) onClose();
          }} />
        </label>
      </div>
      <div className="actions"><button className="quiet" onClick={onClose}>Done</button></div>
    </Dialog>
  );
}
