import type { Stop, Trip } from "../shared/types";
import * as m from "./model";
import { Plan } from "./Plan";
import { RouteBar } from "./RouteBar";
import { editTrip } from "./store";
import { Icon, MoneyInput } from "./ui";

function Categories({ stop, currency, onChange }: { stop: Stop; currency: string; onChange: (s: Stop, message?: string) => void }) {
  const amounts = m.categoryAmounts(stop);
  const ideas = m.CATEGORY_IDEAS.filter((c) => !stop.categories.some((x) => x.name === c));
  const add = (name: string) => onChange({ ...stop, categories: m.addCategory(stop.categories, name) });
  return (
    <>
      {stop.categories.length > 0 && (
        <RouteBar currency={currency}
          segments={stop.categories.map((c, i) => ({ id: c.id, name: c.name, value: amounts[i], color: m.lineColor(i) }))}
          onChange={(v) => onChange({ ...stop, categories: stop.categories.map((c, i) => ({ ...c, share: v[i] / stop.amount })) })} />
      )}
      <ul className="categories">
        {stop.categories.map((c, i) => (
          <li key={c.id}>
            <i style={{ background: m.lineColor(i) }} />
            <input aria-label="Category name" key={c.name} defaultValue={c.name} maxLength={60}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (!name) e.target.value = c.name;
                else if (name !== c.name) onChange({ ...stop, categories: stop.categories.map((x) => (x.id === c.id ? { ...x, name } : x)) });
              }} />
            <span className="pct">{Math.round(c.share * 100)}%</span>
            <MoneyInput value={amounts[i]} currency={currency} label={`Amount for ${c.name}`}
              onSave={(n) => onChange({ ...stop, categories: m.setCategoryAmount(stop, i, n) })} />
            <button className="icon" aria-label={`Delete ${c.name}`}
              onClick={() => onChange({ ...stop, categories: m.removeCategory(stop.categories, c.id) }, `${c.name} deleted`)}><Icon name="trash" /></button>
          </li>
        ))}
      </ul>
      {!stop.categories.length && <p className="empty">Pick what this money is for. You can set each amount afterwards.</p>}
      <div className="row">
        {ideas.map((c) => <button key={c} onClick={() => add(c)}><Icon name="plus" /> {c}</button>)}
        <button onClick={() => add("New category")}><Icon name="plus" /> Your own</button>
      </div>
    </>
  );
}

export function StopPage({ trip, path }: { trip: Trip; path: string[] }) {
  const stop = m.findStop(trip.stops, path);
  const up = `#/trip/${[trip.id, ...path.slice(0, -1)].join("/")}`;
  if (!stop) return <main><p className="empty">This stop was deleted. <a href={`#/trip/${trip.id}`}>Back to {trip.name}</a></p></main>;
  const parent = path.length > 1 ? m.findStop(trip.stops, path.slice(0, -1))! : trip;
  const save = (next: Stop, message?: string) =>
    editTrip(trip.id, (t) => ({ ...t, stops: m.editStop(t.stops, path, () => next) }), message);
  const n = m.nights(stop.startDate, stop.endDate);

  return (
    <main>
      <a className="back" href={up}><Icon name="back" /> {parent.name}</a>
      <header className="page-head">
        <h1>{m.flag(stop.name)} {stop.name}</h1>
        {stop.startDate && <p>{m.formatRange(stop.startDate, stop.endDate)}{n > 0 && `, ${n} ${n === 1 ? "night" : "nights"}`}</p>}
      </header>
      <div className="tabs" role="group" aria-label="How to split this budget">
        <button aria-pressed={stop.split === "categories"} onClick={() => save({ ...stop, split: "categories" })}>Split by category</button>
        <button aria-pressed={stop.split === "stops"} onClick={() => save({ ...stop, split: "stops" })}>Split into smaller stops</button>
      </div>
      {stop.split === "stops" ? (
        <Plan stops={stop.children} goal={stop.amount} currency={trip.currency} base={`#/trip/${[trip.id, ...path].join("/")}`}
          bounds={stop.startDate ? stop : trip}
          onGoal={(amount) => save({ ...stop, amount })}
          onChange={(children, message) => save({ ...stop, children }, message)} />
      ) : (
        <>
          <dl className="ledger">
            <div><dt>Budget here</dt><dd><MoneyInput value={stop.amount} currency={trip.currency} label={`Budget for ${stop.name}`} onSave={(amount) => save({ ...stop, amount })} /></dd></div>
            {n > 0 && <div><dt>A night</dt><dd>{m.money(Math.round(stop.amount / n), trip.currency)}</dd></div>}
          </dl>
          <Categories stop={stop} currency={trip.currency} onChange={save} />
        </>
      )}
    </main>
  );
}
