import type { Trip } from "../shared/types";
import * as m from "./model";
import { editTrip, saveTrip, useStore } from "./store";
import { Icon, Menu } from "./ui";

function when(trip: Trip, now: string): string | undefined {
  if (!trip.startDate || trip.endDate < now) return;
  if (trip.startDate <= now) return "On now";
  const days = m.nights(now, trip.startDate);
  return days === 1 ? "Tomorrow" : `In ${days} days`;
}

function TripCard({ trip, now }: { trip: Trip; now: string }) {
  const travel = m.legTotal(trip.stops) + trip.returnCost;
  const planned = m.stopTotal(trip.stops) + travel;
  const scale = Math.max(planned, trip.budget, 1);
  const spent = m.cents(m.sum(trip.expenses.filter((e) => !e.deleted).map((e) => e.amount)));
  const $ = (n: number) => m.money(n, trip.currency);
  const soon = when(trip, now);
  return (
    <article className="lg-card is-link trip">
      <div className="lg-row">
        {soon && <span className="lg-tag" data-tone={soon === "On now" ? "green" : "teal"}>{soon}</span>}
        {planned > trip.budget && trip.budget > 0 && <span className="lg-status is-bad">{$(planned - trip.budget)} over</span>}
      </div>
      <h3><a href={`#/trip/${trip.id}`}>{trip.name}</a></h3>
      <p>{trip.startDate ? m.formatRange(trip.startDate, trip.endDate, true) : "No dates yet"}</p>
      <div className="mini" aria-hidden="true">
        <i className="is-travel" style={{ width: `${(travel / scale) * 100}%` }} />
        {trip.stops.map((s, i) => <i key={s.id} data-tone={m.stopTone(s, i)} style={{ width: `${(s.amount / scale) * 100}%` }} />)}
      </div>
      <p className="facts lg-num">
        <span>{$(planned)} planned of {$(trip.budget)}</span>
        {spent > 0 && <span>{$(spent)} spent</span>}
      </p>
      <Menu label={`More for ${trip.name}`}>
        <a href={`#/trip/${trip.id}`}><Icon name="plan" /> Open plan</a>
        <a href={`#/spending/${trip.id}`}><Icon name="spending" /> Open spending</a>
        <button type="button" onClick={() => saveTrip(m.duplicateTrip(trip))}><Icon name="copy" /> Duplicate plan</button>
        <hr />
        <button type="button" className="is-danger" onClick={() => editTrip(trip.id, (t) => ({ ...t, deleted: true }), `${trip.name} deleted`)}><Icon name="trash" /> Delete trip</button>
      </Menu>
    </article>
  );
}

export function TripsPage({ onNew }: { onNew: () => void }) {
  const { doc } = useStore();
  const now = m.today();
  const trips = doc.trips.filter((t) => !t.deleted);
  const past = trips.filter((t) => t.endDate && t.endDate < now).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const ahead = trips.filter((t) => !past.includes(t)).sort((a, b) => (a.startDate || "9999").localeCompare(b.startDate || "9999"));
  return (
    <main>
      <header className="page-head"><div><h1>{trips.length ? "Your trips" : "Where to next?"}</h1></div></header>
      {!trips.length && <p className="lead">Set a budget, add the places you'll stop, and see where the money goes along the way.</p>}
      <div className="lg-row">
        <button type="button" className="lg-button is-primary lg-touch" onClick={onNew}><Icon name="plus" /> New trip</button>
        {!trips.length && <button type="button" className="lg-button" onClick={() => { const t = m.exampleTrip(); saveTrip(t); location.hash = `#/trip/${t.id}`; }}>Try an example</button>}
      </div>
      {ahead.length > 0 && <div className="trips lg-enter">{ahead.map((t) => <TripCard key={t.id} trip={t} now={now} />)}</div>}
      {past.length > 0 && (
        <>
          <div className="section-head"><h2>Past trips</h2></div>
          <div className="trips">{past.map((t) => <TripCard key={t.id} trip={t} now={now} />)}</div>
        </>
      )}
    </main>
  );
}
