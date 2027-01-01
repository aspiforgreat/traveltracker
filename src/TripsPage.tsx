import { useState } from "react";
import type { Trip } from "../shared/types";
import { TripDialog } from "./dialogs";
import * as m from "./model";
import { editTrip, saveTrip, useStore } from "./store";
import { Icon } from "./ui";

function TripCard({ trip }: { trip: Trip }) {
  const travel = m.legTotal(trip.stops) + trip.returnCost;
  const planned = m.stopTotal(trip.stops) + travel;
  const scale = Math.max(planned, trip.budget, 1);
  const spent = m.cents(m.sum(trip.expenses.filter((e) => !e.deleted).map((e) => e.amount)));
  const $ = (n: number) => m.money(n, trip.currency);
  return (
    <li className="trip">
      <a href={`#/trip/${trip.id}`}>
        <h2>{trip.name}</h2>
        <p>{trip.startDate ? m.formatRange(trip.startDate, trip.endDate, true) : "No dates yet"}</p>
        <div className="mini" aria-hidden="true">
          <i className="seg-travel" style={{ width: `${(travel / scale) * 100}%` }} />
          {trip.stops.map((s, i) => <i key={s.id} style={{ width: `${(s.amount / scale) * 100}%`, background: m.lineColor(i) }} />)}
        </div>
        <p className="trip-money">
          <span>{$(planned)} planned of {$(trip.budget)}</span>
          {spent > 0 && <span>{$(spent)} spent</span>}
        </p>
      </a>
      <button className="icon" aria-label={`Delete ${trip.name}`}
        onClick={() => editTrip(trip.id, (t) => ({ ...t, deleted: true }), `${trip.name} deleted`)}><Icon name="trash" /></button>
    </li>
  );
}

export function TripsPage() {
  const { doc } = useStore();
  const [adding, setAdding] = useState(false);
  const now = m.today();
  const trips = doc.trips.filter((t) => !t.deleted);
  const past = trips.filter((t) => t.endDate && t.endDate < now).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const ahead = trips.filter((t) => !past.includes(t)).sort((a, b) => (a.startDate || "9999").localeCompare(b.startDate || "9999"));
  return (
    <main>
      <header className="page-head"><h1>{trips.length ? "Your trips" : "Where to next?"}</h1></header>
      {!trips.length && <p className="lead">Set a budget, add the places you'll stop, and see where the money goes along the way.</p>}
      <ul className="trips">{ahead.map((t) => <TripCard key={t.id} trip={t} />)}</ul>
      <div className="row">
        <button className="primary" onClick={() => setAdding(true)}><Icon name="plus" /> New trip</button>
        {!trips.length && <button onClick={() => { const t = m.exampleTrip(); saveTrip(t); location.hash = `#/trip/${t.id}`; }}>Try an example</button>}
      </div>
      {past.length > 0 && <section><h2>Past trips</h2><ul className="trips">{past.map((t) => <TripCard key={t.id} trip={t} />)}</ul></section>}
      {adding && <TripDialog onClose={() => setAdding(false)} />}
    </main>
  );
}
