import { Fragment, useState } from "react";
import type { Stop } from "../shared/types";
import { MoveMoneyDialog, StopDialog } from "./dialogs";
import * as m from "./model";
import { RouteBar } from "./RouteBar";
import { Icon, MoneyInput } from "./ui";
import { notify } from "./store";

interface Props {
  stops: Stop[];
  goal: number;
  currency: string;
  bounds: { startDate: string; endDate: string };
  base: string;
  /** Trips have a way home; the inside of a stop doesn't. */
  returnCost?: number;
  onReturnCost?: (n: number) => void;
  onGoal: (n: number) => void;
  onChange: (stops: Stop[], message?: string) => void;
  spent?: Map<string, number>;
}

export function Plan({ stops, goal, currency, bounds, base, returnCost, onReturnCost, onGoal, onChange, spent }: Props) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Stop>();
  const [moving, setMoving] = useState<{ from?: string; to?: string }>();
  const [dragged, setDragged] = useState<string>();
  const $ = (n: number) => m.money(n, currency);

  const travel = m.legTotal(stops) + (returnCost ?? 0);
  const allocated = m.stopTotal(stops);
  const left = goal - allocated - travel;
  const patch = (id: string, change: Partial<Stop>) => onChange(stops.map((s) => (s.id === id ? { ...s, ...change } : s)));

  const fit = () => {
    const next = m.fitToGoal(stops, goal, travel);
    if (next) onChange(next, "Stops now fit the goal");
    else notify("Travel already uses the whole goal. Raise the goal or lower a travel cost first.");
  };
  const move = (i: number, by: number) => {
    const next = [...stops];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const leg = (stop: Stop, i: number) =>
    i ? `${stops[i - 1].name} to ${stop.name}` : `Getting to ${stop.name}`;

  return (
    <>
      <dl className="ledger">
        <div><dt>Goal</dt><dd><MoneyInput value={goal} currency={currency} label="Budget goal" onSave={onGoal} /></dd></div>
        <div><dt>Stops</dt><dd>{$(allocated)}</dd></div>
        <div><dt>Travel</dt><dd>{$(travel)}</dd></div>
        <div className={left < 0 ? "over" : "left"}><dt>{left < 0 ? "Over by" : "Left"}</dt><dd>{$(Math.abs(left))}</dd></div>
      </dl>

      <RouteBar
        currency={currency}
        segments={stops.map((s, i) => ({ id: s.id, name: s.name, value: s.amount, color: m.lineColor(i) }))}
        fixed={{ name: "Travel", value: travel }}
        spare={left}
        over={-left}
        onChange={(v) => onChange(stops.map((s, i) => ({ ...s, amount: v[i] })))}
      />

      {stops.length > 0 && (
        <div className="row tools">
          <button onClick={fit} disabled={left === 0 || goal <= 0}>Fit stops to goal</button>
          {stops.length > 1 && <button onClick={() => setMoving({})}>Move money</button>}
        </div>
      )}

      <ol className="route">
        {stops.map((stop, i) => {
          const n = m.nights(stop.startDate, stop.endDate);
          const used = spent?.get(stop.id) ?? 0;
          return (
            <Fragment key={stop.id}>
              <li className={`leg${i ? "" : " first"}`}>
                <span>{leg(stop, i)}</span>
                <MoneyInput value={stop.arrivalCost} currency={currency} label={`Travel cost, ${leg(stop, i)}`} onSave={(arrivalCost) => patch(stop.id, { arrivalCost })} />
              </li>
              <li
                className={`stop${dragged && dragged !== stop.id ? " droppable" : ""}`}
                style={{ "--line": m.lineColor(i) } as React.CSSProperties}
                onDragOver={(e) => dragged && e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (dragged && dragged !== stop.id) setMoving({ from: dragged, to: stop.id }); setDragged(undefined); }}
              >
                <a className="stop-main" href={`${base}/${stop.id}`} draggable
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setDragged(stop.id); }}
                  onDragEnd={() => setDragged(undefined)}>
                  <strong>{m.flag(stop.name)} {stop.name}</strong>
                  <span className="sub">
                    {stop.startDate && <span>{m.formatRange(stop.startDate, stop.endDate)}</span>}
                    {n > 0 && <span>{n} {n === 1 ? "night" : "nights"}, {$(Math.round(stop.amount / n))} a night</span>}
                    {used > 0 && <span className={used > stop.amount ? "bad" : ""}>{$(m.cents(used))} spent</span>}
                    {!stop.startDate && !used && <span>Split this budget</span>}
                  </span>
                </a>
                <MoneyInput value={stop.amount} currency={currency} label={`Budget for ${stop.name}`} onSave={(amount) => patch(stop.id, { amount })} />
                <div className="stop-tools">
                  <button className="icon" aria-label={`Move ${stop.name} earlier`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" /></button>
                  <button className="icon" aria-label={`Move ${stop.name} later`} disabled={i === stops.length - 1} onClick={() => move(i, 1)}><Icon name="down" /></button>
                  <button className="icon" aria-label={`Edit ${stop.name}`} onClick={() => setEditing(stop)}><Icon name="edit" /></button>
                  <button className="icon" aria-label={`Delete ${stop.name}`} onClick={() => onChange(stops.filter((s) => s.id !== stop.id), `${stop.name} deleted`)}><Icon name="trash" /></button>
                </div>
              </li>
            </Fragment>
          );
        })}
        {stops.length > 0 && onReturnCost && (
          <li className="leg last">
            <span>Getting home</span>
            <MoneyInput value={returnCost ?? 0} currency={currency} label="Travel cost, getting home" onSave={onReturnCost} />
          </li>
        )}
      </ol>

      {!stops.length && <p className="empty">No stops yet. Add the first place you'll stay and what you want to spend there.</p>}
      <button className="primary add" onClick={() => setAdding(true)}><Icon name="plus" /> Add a stop</button>

      {(adding || editing) && (
        <StopDialog stop={editing} bounds={bounds} spare={left} currency={currency}
          onClose={() => { setAdding(false); setEditing(undefined); }}
          onSave={(s) => onChange(editing ? stops.map((x) => (x.id === s.id ? s : x)) : m.insertStop(stops, s))} />
      )}
      {moving && (
        <MoveMoneyDialog stops={stops} {...moving} currency={currency} onClose={() => setMoving(undefined)}
          onMove={(from, to, amount) => onChange(
            stops.map((s) => (s.id === from ? { ...s, amount: s.amount - amount } : s.id === to ? { ...s, amount: s.amount + amount } : s)),
            `${$(amount)} moved`,
          )} />
      )}
    </>
  );
}
