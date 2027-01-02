import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import type { Stop, Trip } from "../shared/types";
import { Calendar } from "./Calendar";
import { TripDialog } from "./dialogs";
import * as m from "./model";
import { Plan } from "./Plan";
import { active, categoryTone, Meters, Spending, spentByCategory, total } from "./Spending";
import { StopPage } from "./StopPage";
import { deleteTrip, editTrip, saveTrip } from "./store";
import { download, Icon, Menu } from "./ui";

export type Pane = "trip" | "spending" | "calendar";

// Gestures that already mean something where they start.
const OWN_GESTURE = "input, textarea, select, dialog, .lg-swipe, .routebar, [data-grip], .cal, .lg-calendar, .lg-menu";

/** On a narrow screen, a sideways swipe turns from stops to expenses and back. */
function useSwipe(turn: (to: -1 | 1) => void) {
  const from = useRef<{ x: number; y: number }>(undefined);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      from.current = e.touches.length === 1 && !(e.target as Element).closest(OWN_GESTURE) ? { x: t.clientX, y: t.clientY } : undefined;
    },
    onTouchEnd: (e: TouchEvent) => {
      if (!from.current) return;
      const dx = e.changedTouches[0].clientX - from.current.x, dy = e.changedTouches[0].clientY - from.current.y;
      from.current = undefined;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) turn(dx < 0 ? 1 : -1);
    },
  };
}

export function TripPage({ trip, path, pane, wide, adding, onAdding }: {
  trip: Trip; path: string[]; pane: Pane; wide: boolean; adding: boolean; onAdding: (open: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const n = m.nights(trip.startDate, trip.endDate);
  const stop = path.length ? m.findStop(trip.stops, path) : undefined;
  const address = (to: Pane) => `#/${[to, trip.id, ...(to === "calendar" ? [] : path)].join("/")}`;
  const order: Pane[] = ["trip", "spending", "calendar"];
  const swipe = useSwipe((step) => {
    const next = order[order.indexOf(pane) + step];
    if (next) location.hash = address(next);
  });
  // Remembered so that the new pane can arrive from the side it lives on.
  const seen = useRef({ pane, from: "" });
  if (seen.current.pane !== pane) seen.current = { pane, from: order.indexOf(pane) > order.indexOf(seen.current.pane) ? "from-right" : "from-left" };

  const head = !path.length && (
    <header className="page-head">
      <div>
        <h1>{trip.name}</h1>
        {trip.startDate && <p>{m.formatRange(trip.startDate, trip.endDate, true)}{n > 0 && `, ${n} ${n === 1 ? "night" : "nights"}`}</p>}
        {trip.description && <p>{trip.description}</p>}
      </div>
      <Menu label="More for this trip">
        <button type="button" onClick={() => setEditing(true)}><Icon name="edit" /> Edit trip</button>
        <button type="button" onClick={() => { const copy = m.duplicateTrip(trip); saveTrip(copy); location.hash = `#/trip/${copy.id}`; }}><Icon name="copy" /> Duplicate plan</button>
        {(active(trip).length > 0 || m.tripTravel(trip).length > 0) && <button type="button" onClick={() => download(`${trip.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "trip"}-expenses.csv`, `\uFEFF${m.expensesCsv(trip)}`, "text/csv")}><Icon name="download" /> Expenses as spreadsheet</button>}
        <hr />
        <button type="button" className="is-danger" onClick={() => { location.hash = "#/"; deleteTrip(trip); }}><Icon name="trash" /> Delete trip</button>
      </Menu>
    </header>
  );

  // In a stop: it between its neighbours, then the smaller stops inside it.
  const calendars = stop ? (
    <>
      <section className="lg-card" aria-label={`Dates of ${stop.name} and the stops around it`}>
        <Calendar key={stop.id} trip={trip} path={path} />
      </section>
      {stop.children.length > 0 && (
        <section className="lg-card" aria-label={`Smaller stops in ${stop.name}`}>
          <b>Inside {stop.name}</b>
          <Calendar key={`in${stop.id}`} trip={trip} path={path} inside />
        </section>
      )}
    </>
  ) : !path.length && wide && (
    <section className="lg-card" aria-label="Calendar">
      <div className="cal-head">
        <b>Calendar</b>
        <a className="lg-button is-small is-quiet" href={address("calendar")}>Open full size</a>
      </div>
      <Calendar trip={trip} small />
    </section>
  );
  // Up one level, and along to the stops before and after, staying on what is shown.
  const parent = path.length > 1 ? m.findStop(trip.stops, path.slice(0, -1)) : undefined;
  const level = parent?.children ?? trip.stops;
  const at = level.findIndex((s) => s.id === path.at(-1));
  const to = (id: string) => `#/${[pane, trip.id, ...path.slice(0, -1), id].join("/")}`;
  const step = (other: Stop | undefined, name: "Previous" | "Next") =>
    other && (
      <a className={`lg-button is-small ${name.toLowerCase()}`} href={to(other.id)} aria-label={`${name} stop: ${other.name}`}>
        {name === "Previous" && <Icon name="back" />}<span>{other.name}</span>{name === "Next" && <Icon name="back" />}
      </a>
    );
  const nav = !!stop && (
    <nav className="stop-nav" aria-label="Stops">
      <a className="lg-button is-quiet back" href={`#/${[pane, trip.id, ...path.slice(0, -1)].join("/")}`}><Icon name="back" /> <span>{(parent ?? trip).name}</span></a>
      <span className="lg-spacer" />
      {step(level[at - 1], "Previous")}
      {step(level[at + 1], "Next")}
    </nav>
  );

  const stops: ReactNode = path.length ? <StopPage key={path.join("/")} trip={trip} path={path} calendar={!wide && calendars} /> : (
    <>
      <Plan stops={trip.stops} goal={trip.budget} currency={trip.currency} bounds={trip} base={`#/trip/${trip.id}`}
        returnCost={trip.returnCost} spent={total(active(trip), (e) => e.stopId)}
        onReturnCost={(returnCost) => editTrip(trip.id, (t) => ({ ...t, returnCost }))}
        onGoal={(budget) => editTrip(trip.id, (t) => ({ ...t, budget }))}
        onChange={(next, message) => editTrip(trip.id, (t) => ({ ...t, stops: next }), message)} />
      {trip.stops.length > 0 && <Meters title="Where the money goes" planned={m.plannedByCategory(trip.stops, trip.returnCost)} spent={spentByCategory(trip)} currency={trip.currency} tone={categoryTone} />}
    </>
  );
  const expenses = (!path.length || stop) && <Spending key={stop?.id ?? "all"} trip={trip} stop={stop} adding={adding} onAdding={onAdding} />;

  return (
    <main className={wide && pane !== "calendar" ? "is-split" : undefined} {...(wide ? {} : swipe)}>
      {head}
      {nav}
      {pane === "calendar" ? <Calendar trip={trip} /> : wide ? (
        <>
          <div className="column">{stops}</div>
          {expenses && <aside className="column side" aria-label="Calendar and expenses">{calendars}{expenses}</aside>}
        </>
      ) : (
        <>
          <div className="lg-segmented panes on-tablet" role="group" aria-label="Show">
            <button type="button" aria-pressed={pane === "trip"} onClick={() => { location.hash = address("trip"); }}><Icon name="plan" /> Stops</button>
            <button type="button" aria-pressed={pane === "spending"} onClick={() => { location.hash = address("spending"); }}><Icon name="spending" /> Expenses</button>
          </div>
          <div key={pane} className={`column pane ${seen.current.from}`}>{pane === "spending" ? expenses : stops}</div>
        </>
      )}
      {editing && <TripDialog trip={trip} onClose={() => setEditing(false)} />}
    </main>
  );
}
