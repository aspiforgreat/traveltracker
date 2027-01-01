import { useState } from "react";
import type { Expense, Trip } from "../shared/types";
import { ExpenseDialog, TripDialog } from "./dialogs";
import * as m from "./model";
import { Plan } from "./Plan";
import { editTrip } from "./store";
import { Icon } from "./ui";

const active = (trip: Trip) => trip.expenses.filter((e) => !e.deleted);
function total(expenses: Expense[], by: (e: Expense) => string) {
  const out = new Map<string, number>();
  for (const e of expenses) out.set(by(e), (out.get(by(e)) ?? 0) + e.amount);
  return out;
}

/** Plan and spending side by side: the track is the plan, the fill is what's gone. */
function Meter({ name, planned, spent, currency, max }: { name: string; planned: number; spent?: number; currency: string; max: number }) {
  const over = spent !== undefined && spent > planned;
  const width = (n: number) => `${(n / max) * 100}%`;
  return (
    <li className="meter">
      <span className="meter-name">{name}</span>
      <span className="meter-value">
        {spent === undefined ? m.money(planned, currency) : <><b className={over ? "bad" : ""}>{m.money(m.cents(spent), currency)}</b> of {m.money(planned, currency)}</>}
      </span>
      <span className="meter-track" aria-hidden="true">
        <i className={spent === undefined ? "full" : ""} style={{ width: width(planned) }} />
        {spent !== undefined && <i className={over ? "used over" : "used"} style={{ width: width(spent) }} />}
      </span>
    </li>
  );
}

function Meters({ title, planned, spent, currency }: { title: string; planned: Map<string, number>; spent?: Map<string, number>; currency: string }) {
  const names = [...new Set([...planned.keys(), ...(spent?.keys() ?? [])])];
  if (!names.length) return null;
  const max = Math.max(1, ...planned.values(), ...(spent?.values() ?? []));
  return (
    <section>
      <h2>{title}</h2>
      <ul className="meters">
        {names.map((n) => <Meter key={n} name={n} planned={planned.get(n) ?? 0} spent={spent && (spent.get(n) ?? 0)} currency={currency} max={max} />)}
      </ul>
    </section>
  );
}

function Spending({ trip }: { trip: Trip }) {
  const [dialog, setDialog] = useState<Expense | "new">();
  const expenses = active(trip).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  const spent = m.cents(m.sum(expenses.map((e) => e.amount)));
  const left = m.cents(trip.budget - spent);
  const $ = (n: number) => m.money(n, trip.currency);
  const now = m.today();
  const daysLeft = trip.startDate <= now && now <= trip.endDate ? m.nights(now, trip.endDate) + 1 : 0;
  const names = new Map(trip.stops.map((s) => [s.id, s.name]));
  const stopName = (e: Expense) => names.get(e.stopId) ?? "Whole trip";
  const planned = m.plannedByCategory(trip.stops, trip.returnCost);
  const byStop = new Map<string, number>();
  for (const s of trip.stops) byStop.set(s.name, (byStop.get(s.name) ?? 0) + s.amount);
  const wholeTrip = m.legTotal(trip.stops) + trip.returnCost;
  if (wholeTrip || expenses.some((e) => stopName(e) === "Whole trip")) byStop.set("Whole trip", wholeTrip);
  const put = (expense: Expense, message?: string) =>
    editTrip(trip.id, (t) => ({
      ...t,
      expenses: t.expenses.some((e) => e.id === expense.id) ? t.expenses.map((e) => (e.id === expense.id ? expense : e)) : [...t.expenses, expense],
    }), message);

  return (
    <>
      <dl className="ledger">
        <div><dt>Goal</dt><dd>{$(trip.budget)}</dd></div>
        <div><dt>Spent</dt><dd>{$(spent)}</dd></div>
        <div className={left < 0 ? "over" : "left"}><dt>{left < 0 ? "Over by" : "Left"}</dt><dd>{$(Math.abs(left))}</dd></div>
        {daysLeft > 0 && left > 0 && <div><dt>A day from now</dt><dd>{$(Math.floor(left / daysLeft))}</dd></div>}
      </dl>
      <button className="primary add" onClick={() => setDialog("new")}><Icon name="plus" /> Add an expense</button>
      {!expenses.length && <p className="empty">Nothing spent yet. Flights and bookings you've already paid count too.</p>}
      {expenses.length > 0 && (
        <>
          <ul className="expenses">
            {expenses.map((e, i) => (
              <li key={e.id}>
                <time dateTime={e.date}>{e.date !== expenses[i - 1]?.date && m.formatDay(e.date)}</time>
                <button className="expense" onClick={() => setDialog(e)}>
                  <strong>{e.note || e.category}</strong>
                  <span className="sub">{e.note && <span>{e.category}</span>}<span>{stopName(e)}</span></span>
                </button>
                <b>{$(e.amount)}</b>
                <button className="icon" aria-label={`Delete ${e.note || e.category}`} onClick={() => put({ ...e, deleted: true, updatedAt: Date.now() }, "Expense deleted")}><Icon name="trash" /></button>
              </li>
            ))}
          </ul>
          <Meters title="By stop" planned={byStop} spent={total(expenses, stopName)} currency={trip.currency} />
          <Meters title="By category" planned={planned} spent={total(expenses, (e) => e.category)} currency={trip.currency} />
        </>
      )}
      {dialog && (
        <ExpenseDialog trip={trip} expense={dialog === "new" ? undefined : dialog} onSave={(e) => put(e)} onClose={() => setDialog(undefined)}
          categories={[...planned.keys()].filter((c) => c !== m.UNSORTED)} />
      )}
    </>
  );
}

export function TripPage({ trip, tab }: { trip: Trip; tab: "plan" | "spending" }) {
  const [editing, setEditing] = useState(false);
  const n = m.nights(trip.startDate, trip.endDate);
  return (
    <main>
      <a className="back" href="#/"><Icon name="back" /> All trips</a>
      <header className="page-head">
        <h1>{trip.name}</h1>
        {trip.startDate && <p>{m.formatRange(trip.startDate, trip.endDate, true)}{n > 0 && `, ${n} ${n === 1 ? "night" : "nights"}`}</p>}
        {trip.description && <p>{trip.description}</p>}
        <button className="icon" aria-label="Edit trip" onClick={() => setEditing(true)}><Icon name="edit" /></button>
      </header>
      <nav className="tabs" aria-label="Trip">
        <a href={`#/trip/${trip.id}`} aria-current={tab === "plan" ? "page" : undefined}>Plan</a>
        <a href={`#/spending/${trip.id}`} aria-current={tab === "spending" ? "page" : undefined}>Spending</a>
      </nav>
      {tab === "spending" ? <Spending trip={trip} /> : (
        <>
          <Plan stops={trip.stops} goal={trip.budget} currency={trip.currency} bounds={trip} base={`#/trip/${trip.id}`}
            returnCost={trip.returnCost} spent={total(active(trip), (e) => e.stopId)}
            onReturnCost={(returnCost) => editTrip(trip.id, (t) => ({ ...t, returnCost }))}
            onGoal={(budget) => editTrip(trip.id, (t) => ({ ...t, budget }))}
            onChange={(stops, message) => editTrip(trip.id, (t) => ({ ...t, stops }), message)} />
          {trip.stops.length > 0 && <Meters title="Where the money goes" planned={m.plannedByCategory(trip.stops, trip.returnCost)} currency={trip.currency} />}
        </>
      )}
      {editing && <TripDialog trip={trip} onClose={() => setEditing(false)} />}
    </main>
  );
}
