import { useRef, useState } from "react";
import type { Expense, Stop, Trip } from "../shared/types";
import { ExpenseDialog } from "./dialogs";
import * as m from "./model";
import { editTrip, stamp } from "./store";
import { Icon, Meter, Roll, useGlassEvent, useSafeId } from "./ui";

export const active = (trip: Trip) => trip.expenses.filter((e) => !e.deleted);
export function total(expenses: Expense[], by: (e: Expense) => string) {
  const out = new Map<string, number>();
  for (const e of expenses) out.set(by(e), (out.get(by(e)) ?? 0) + e.amount);
  return out;
}

export function Meters({ title, planned, spent, currency, tone }: {
  title: string; planned: Map<string, number>; spent?: Map<string, number>; currency: string; tone: (name: string) => string | undefined;
}) {
  const names = [...new Set([...planned.keys(), ...(spent?.keys() ?? [])])];
  if (!names.length) return null;
  const max = Math.max(1, ...planned.values(), ...(spent?.values() ?? []));
  return (
    <>
      <div className="section-head"><h2>{title}</h2></div>
      <ul className="lg-list">
        {names.map((n) => <Meter key={n} name={n} tone={tone(n)} planned={planned.get(n) ?? 0} spent={spent && (spent.get(n) ?? 0)} currency={currency} max={max} />)}
      </ul>
    </>
  );
}
/** What has gone on each category, travel from the plan included. Nothing until something is spent. */
export function spentByCategory(trip: Trip) {
  const out = total(active(trip), (e) => e.category);
  const booked = m.sum(m.tripTravel(trip).map((t) => t.amount));
  if (booked) out.set(m.TRAVEL, (out.get(m.TRAVEL) ?? 0) + booked);
  return out.size ? out : undefined;
}
export const categoryTone = (name: string) => (name === m.UNSORTED ? undefined : m.categoryTone(name));

function DayFilter({ days, day, onDay }: { days: string[]; day: string; onDay: (day: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useGlassEvent<string>(ref, "change", (e) => onDay(e.detail));
  return <div className="lg-calendar" ref={ref} data-value={day || undefined} data-marks={days.join(" ")} />;
}

/** The expenses of a trip, or of one stop and the stops inside it. */
export function Spending({ trip, stop, adding, onAdding }: { trip: Trip; stop?: Stop; adding: boolean; onAdding: (open: boolean) => void }) {
  const [editing, setEditing] = useState<Expense>();
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<string[]>([]);
  const [day, setDay] = useState("");
  const [calendar, setCalendar] = useState(false);
  const fold = useSafeId();
  const inside = stop && new Set(m.stopIds(stop));
  const all = active(trip).filter((e) => !inside || inside.has(e.stopId)).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  // Travel typed into the plan is money spent too. Inside a stop, that is the travel between its smaller stops.
  const travel = stop ? m.travelCosts(stop.split === "stops" ? stop.children : [], undefined, m.stopPath(trip.stops, stop.id)) : m.tripTravel(trip);
  const booked = m.sum(travel.map((t) => t.amount));
  const spent = m.cents(m.sum(all.map((e) => e.amount)) + booked);
  const goal = stop ? stop.amount : trip.budget;
  const dates = stop ?? trip;
  const left = m.cents(goal - spent);
  const $ = (n: number) => m.money(n, trip.currency);
  const now = m.today();
  const daysLeft = dates.startDate && dates.startDate <= now && now <= dates.endDate ? m.nights(now, dates.endDate) + 1 : 0;
  const share = goal > 0 ? Math.round((spent / goal) * 100) : 0;
  const time = m.daysGone(dates, now);
  const names = new Map(m.flatStops(trip.stops).map(({ stop: s }) => [s.id, s.name]));
  const stopName = (e: Expense) => names.get(e.stopId) ?? "Whole trip";
  const planned = stop ? m.plannedByCategory([stop]) : m.plannedByCategory(trip.stops, trip.returnCost);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = all.filter((e) => {
    const text = `${e.note} ${e.category} ${stopName(e)}`.toLowerCase();
    return (!day || e.date === day) && words.every((w) => text.includes(w));
  });
  const counts = new Map<string, number>();
  for (const e of matches) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  // A filter that no longer matches anything can't be tapped off, so it lapses.
  const filters = only.filter((c) => all.some((e) => e.category === c));
  const shown = filters.length ? matches.filter((e) => filters.includes(e.category)) : matches;
  const filtered = shown.length !== all.length || filters.length > 0 || !!day || !!query;
  const groups = Map.groupBy(shown, (e) => e.date);
  const put = (expense: Expense, message?: string) =>
    editTrip(trip.id, (t) => ({
      ...t,
      expenses: t.expenses.some((e) => e.id === expense.id) ? t.expenses.map((e) => (e.id === expense.id ? expense : e)) : [...t.expenses, expense],
    }), message);
  const remove = (e: Expense) => put({ ...e, deleted: true, updatedAt: stamp(e.updatedAt) }, "Expense deleted");

  return (
    <>
      <section className="lg-card summary" aria-label="Expenses">
        <div className="summary-main">
          <div>
            <span className="lg-label">{left < 0 ? "Over the goal by" : "Left to spend"}</span>
            <Roll className="big" value={$(Math.abs(left))} />
            <div className="lg-row">
              <span className="lg-tag" data-tone={left < 0 ? "rose" : "teal"}>{share}% of the money spent</span>
              {dates.startDate && <span className="lg-tag" data-tone="indigo">{time}% of the days gone</span>}
            </div>
          </div>
          <div className="lg-rings" data-values={dates.startDate ? `${share} ${time}` : `${share}`} data-tones={`${left < 0 ? "rose" : "teal"} indigo`}
            aria-label={`${share} percent of the money spent${dates.startDate ? `, ${time} percent of the days gone` : ""}`} />
        </div>
        <div className="summary-facts">
          <div><span className="lg-label">{stop ? "Budget here" : "Goal"}</span><Roll value={$(goal)} /></div>
          <div><span className="lg-label">{booked ? "Spent, with travel" : "Spent"}</span><Roll value={$(spent)} /></div>
          {daysLeft > 0 && left > 0 && <div><span className="lg-label">A day from now</span><Roll value={$(Math.floor(left / daysLeft))} /></div>}
        </div>
      </section>

      <div className="section-head">
        <h2>{stop ? `Expenses in ${stop.name}` : "Expenses"}</h2>
        <button type="button" className="lg-button is-primary lg-touch" onClick={() => onAdding(true)}><Icon name="plus" /> Add an expense</button>
      </div>
      {!all.length && <p className="lead">{booked ? "Nothing spent besides the travel in your plan." : "Nothing spent yet."}</p>}

      {all.length > 0 && (
        <>
          <div className="filters">
            <label className="lg-search lg-glass">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
              <input type="search" placeholder="Search expenses" aria-label="Search expenses" value={query} onChange={(e) => setQuery(e.target.value)} />
              <button type="button" aria-label="Clear search" onClick={() => setQuery("")} />
            </label>
            <button type="button" className="lg-chip" aria-pressed={!!day} aria-expanded={calendar} aria-controls={fold} onClick={() => setCalendar(!calendar)}>
              <Icon name="calendar" /> {day ? m.formatDay(day) : "Any day"}
            </button>
            {[...new Set(all.map((e) => e.category))].map((c) => (
              <button key={c} type="button" className="lg-chip" data-tone={m.categoryTone(c)} aria-pressed={filters.includes(c)} disabled={!counts.get(c) && !filters.includes(c)}
                onClick={() => setOnly(filters.includes(c) ? filters.filter((x) => x !== c) : [...filters, c])}>
                {c} <span className="lg-count">{counts.get(c) ?? 0}</span>
              </button>
            ))}
          </div>
          <div className={`lg-fold${calendar ? " is-open" : ""}`} id={fold}>
            <div>
              <div className="lg-card day-filter">
                <DayFilter days={[...new Set(all.map((e) => e.date))]} day={day} onDay={setDay} />
                {day && <button type="button" className="lg-button" onClick={() => setDay("")}>Show every day</button>}
              </div>
            </div>
          </div>
          {filtered && (
            <p className="lg-row filter-note">
              <span>{shown.length ? `${shown.length} of ${all.length} expenses, ${$(m.cents(m.sum(shown.map((e) => e.amount))))}` : "No expenses match."}</span>
              <button type="button" className="lg-button is-small is-quiet" onClick={() => { setQuery(""); setOnly([]); setDay(""); }}>Clear filters</button>
            </p>
          )}
          {[...groups].map(([date, expenses]) => (
            <section key={date} className="day">
              <h3><time dateTime={date}>{m.formatDay(date)}</time><span className="lg-num">{$(m.cents(m.sum(expenses.map((e) => e.amount))))}</span></h3>
              <ul className="lg-list">
                {expenses.map((e) => (
                  <li key={e.id} className="lg-swipe">
                    <div className="lg-swipe-face">
                      <span className="lg-appicon" data-tone={m.categoryTone(e.category)} aria-hidden="true">{e.category.charAt(0)}</span>
                      <button type="button" className="expense" onClick={() => setEditing(e)}>
                        <b>{e.note || e.category}</b>
                        <span className="facts">{e.note && <span>{e.category}</span>}<span>{stopName(e)}</span>{e.paid && <span>{m.money(e.paid.amount, e.paid.currency)}</span>}</span>
                      </button>
                      <span className="lg-end">{$(e.amount)}</span>
                    </div>
                    <div className="lg-swipe-actions">
                      <button type="button" data-tone="blue" aria-label={`Edit ${e.note || e.category}`} onClick={() => setEditing(e)}><Icon name="edit" /></button>
                      <button type="button" className="is-danger" aria-label={`Delete ${e.note || e.category}`} onClick={() => remove(e)}><Icon name="trash" /></button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      {(adding || editing) && (
        <ExpenseDialog trip={trip} stopId={stop?.id} expense={editing} onSave={(e) => put(e)} onDelete={remove}
          onClose={() => { onAdding(false); setEditing(undefined); }}
          categories={[...planned.keys()].filter((c) => c !== m.UNSORTED)} />
      )}
    </>
  );
}
