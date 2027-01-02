import { useState, type ReactNode } from "react";
import type { Stop, Trip } from "../shared/types";
import * as m from "./model";
import { Plan, StopIcon } from "./Plan";
import { RouteBar } from "./RouteBar";
import { editTrip } from "./store";
import { Icon, MoneyInput, Roll, ScrubField } from "./ui";

function Categories({ stop, currency, spent, onChange }: { stop: Stop; currency: string; spent: Map<string, number>; onChange: (s: Stop, message?: string) => void }) {
  const amounts = m.categoryAmounts(stop);
  const ideas = m.CATEGORY_IDEAS.filter((c) => !stop.categories.some((x) => x.name === c));
  const [fresh, setFresh] = useState<string>();
  const add = (name: string, rename = false) => {
    const categories = m.addCategory(stop.categories, name);
    if (rename) setFresh(categories.at(-1)!.id);
    onChange({ ...stop, categories });
  };
  return (
    <>
      <div className="section-head"><h2>What it's for</h2></div>
      {stop.categories.length > 0 ? (
        <ul className="lg-list">
          {stop.categories.map((c, i) => (
            <li key={c.id} data-tone={m.categoryTone(c.name)} className="category">
              <i className="dot" />
              <input key={c.name} className="lg-input" aria-label="Category name" defaultValue={c.name} maxLength={60} autoFocus={c.id === fresh} onFocus={(e) => c.id === fresh && e.target.select()}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (!name) e.target.value = c.name;
                  else if (name !== c.name) onChange({ ...stop, categories: stop.categories.map((x) => (x.id === c.id ? { ...x, name } : x)) });
                }} />
              {spent.has(c.name) && <span className={`gone${spent.get(c.name)! > amounts[i] ? " is-over" : ""}`}>{m.money(m.cents(spent.get(c.name)!), currency)} spent</span>}
              <span className="lg-end">{Math.round(c.share * 100)}%</span>
              <MoneyInput value={amounts[i]} currency={currency} label={`Amount for ${c.name}`}
                onSave={(n) => onChange(m.withCategoryAmount(stop, i, n))} />
              <button type="button" className="lg-button is-icon is-quiet" aria-label={`Delete ${c.name}`}
                onClick={() => onChange({ ...stop, categories: m.removeCategory(stop.categories, c.id) }, `${c.name} deleted`)}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      ) : <p className="lead">Pick what this money is for. You can set each amount afterwards.</p>}
      <div className="lg-row">
        {ideas.map((c) => <button key={c} type="button" className="lg-chip" data-tone={m.categoryTone(c)} onClick={() => add(c)}><Icon name="plus" /> {c}</button>)}
        <button type="button" className="lg-chip" onClick={() => add("New category", true)}><Icon name="plus" /> Your own</button>
      </div>
    </>
  );
}

export function StopPage({ trip, path, calendar }: { trip: Trip; path: string[]; calendar?: ReactNode }) {
  const stop = m.findStop(trip.stops, path);
  if (!stop) return <p className="lead">This stop was deleted. <a href={`#/trip/${trip.id}`}>Back to {trip.name}</a></p>;
  const up = `#/trip/${[trip.id, ...path.slice(0, -1)].join("/")}`;
  const parent = path.length > 1 ? m.findStop(trip.stops, path.slice(0, -1)) : undefined;
  const siblings = parent?.children ?? trip.stops;
  const save = (next: Stop, message?: string) =>
    editTrip(trip.id, (t) => ({ ...t, stops: m.editStop(t.stops, path, () => next) }), message);
  const n = m.nights(stop.startDate, stop.endDate);
  const amounts = m.categoryAmounts(stop);
  const inside = new Set(m.stopIds(stop));
  const logged = trip.expenses.filter((e) => !e.deleted && inside.has(e.stopId));
  const byStop = new Map<string, number>(), byCategory = new Map<string, number>();
  for (const e of logged) {
    byStop.set(e.stopId, (byStop.get(e.stopId) ?? 0) + e.amount);
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
  }

  return (
    <>
      <a className="lg-button is-quiet back" href={up}><Icon name="back" /> {(parent ?? trip).name}</a>
      <header className="page-head">
        <StopIcon name={stop.name} tone={m.stopTone(stop, siblings.indexOf(stop))} />
        <div>
          <h1>{stop.name}</h1>
          {stop.startDate && <p>{m.formatRange(stop.startDate, stop.endDate)}{n > 0 && `, ${n} ${n === 1 ? "night" : "nights"}`}</p>}
        </div>
      </header>
      {calendar}
      {(path.length < m.MAX_LEVELS || stop.split === "stops") && <div className="lg-segmented" role="group" aria-label="How to split this budget">
        <button type="button" aria-pressed={stop.split === "categories"} onClick={() => save({ ...stop, split: "categories" })}>By category</button>
        <button type="button" aria-pressed={stop.split === "stops"} onClick={() => save({ ...stop, split: "stops" })}>By smaller stops</button>
      </div>}
      {stop.split === "stops" ? (
        <Plan stops={stop.children} goal={stop.amount} currency={trip.currency} base={`#/trip/${[trip.id, ...path].join("/")}`}
          bounds={stop.startDate ? stop : trip}
          spent={byStop}
          onGoal={(amount) => save({ ...stop, amount })}
          onChange={(children, message) => save({ ...stop, children }, message)} />
      ) : (
        <>
          <section className="lg-card summary" aria-label="Budget">
            <div className="summary-facts">
              <ScrubField label="Budget here" value={stop.amount} onSave={(amount) => save({ ...stop, amount })} />
              {n > 0 && <div><span className="lg-label">A night</span><Roll value={m.money(Math.round(stop.amount / n), trip.currency)} /></div>}
            </div>
            {stop.categories.length > 0 && (
              <RouteBar currency={trip.currency}
                segments={stop.categories.map((c, i) => ({ id: c.id, name: c.name, value: amounts[i], tone: m.categoryTone(c.name) }))}
                onChange={(v) => save({ ...stop, categories: stop.categories.map((c, i) => ({ ...c, share: v[i] / stop.amount })) })} />
            )}
          </section>
          <Categories stop={stop} currency={trip.currency} spent={byCategory} onChange={save} />
        </>
      )}
    </>
  );
}
