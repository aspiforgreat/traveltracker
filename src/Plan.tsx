import { useRef, useState, type CSSProperties } from "react";
import type { Stop } from "../shared/types";
import { MoveMoneyDialog, StopDialog } from "./dialogs";
import * as m from "./model";
import { RouteBar } from "./RouteBar";
import { notify } from "./store";
import { Icon, Menu, MoneyInput, Roll, ScrubField, useGlassEvent } from "./ui";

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

export const StopIcon = ({ name, tone }: { name: string; tone: string }) => (
  <span className="lg-appicon" data-tone={tone} aria-hidden="true">{m.flag(name) || name.trim().charAt(0).toUpperCase()}</span>
);

export function Plan({ stops, goal, currency, bounds, base, returnCost, onReturnCost, onGoal, onChange, spent }: Props) {
  // The place in the list where a new stop goes; -1 lets its dates decide.
  const [adding, setAdding] = useState<number>();
  const [editing, setEditing] = useState<Stop>();
  const [moving, setMoving] = useState<{ from?: string; to?: string }>();
  const [dragged, setDragged] = useState<string>();
  const list = useRef<HTMLUListElement>(null);
  const $ = (n: number) => m.money(n, currency);

  const travel = m.legTotal(stops) + (returnCost ?? 0);
  const allocated = m.stopTotal(stops);
  const left = goal - allocated - travel;
  const used = goal > 0 ? Math.round(((allocated + travel) / goal) * 100) : 0;
  const patch = (id: string, change: Partial<Stop>) => onChange(stops.map((s) => (s.id === id ? { ...s, ...change } : s)));

  useGlassEvent<{ from: number; to: number }>(list, "sort", (e) => {
    e.preventDefault(); // React moves the row, not the library
    const next = stops.map((s, i) => ({ ...s, tone: m.stopTone(s, i) }));
    next.splice(e.detail.to, 0, ...next.splice(e.detail.from, 1));
    onChange(next, `${stops[e.detail.from].name} moved`);
  });

  const fit = () => {
    const next = m.fitToGoal(stops, goal, travel);
    if (next) onChange(next, "Stops now fit the goal");
    else notify("Travel already uses the whole goal. Raise the goal or lower a travel cost first.");
  };
  const leg = (stop: Stop, i: number) => (i ? `${stops[i - 1].name} to ${stop.name}` : `Getting to ${stop.name}`);

  return (
    <>
      <section className="lg-card summary" aria-label="Budget">
        <div className="summary-main">
          <div>
            <span className="lg-label">{goal <= 0 ? "Planned so far" : left < 0 ? "Over the goal by" : "Left to plan"}</span>
            <Roll className="big" value={$(goal <= 0 ? allocated + travel : Math.abs(left))} />
          </div>
          {goal > 0 && <div className="lg-tank" data-tone={left < 0 ? "rose" : undefined} data-value={Math.min(used, 100)} aria-label="Share of the goal planned">
            <span>{used}%</span>
          </div>}
        </div>
        <div className="summary-facts">
          <ScrubField label="Goal" value={goal} onSave={onGoal} />
          <div><span className="lg-label">Stops</span><Roll value={$(allocated)} /></div>
          <div><span className="lg-label">Travel</span><Roll value={$(travel)} /></div>
        </div>
        <RouteBar
          currency={currency}
          segments={stops.map((s, i) => ({ id: s.id, name: s.name, value: s.amount, tone: m.stopTone(s, i) }))}
          fixed={{ name: "Travel", value: travel }}
          spare={left}
          onChange={(v) => onChange(stops.map((s, i) => ({ ...s, amount: v[i] })))}
        />
        {stops.length > 0 && (
          <div className="lg-row">
            <button type="button" className="lg-button" onClick={fit} disabled={left === 0 || goal <= 0}><Icon name="fit" /> Fit stops to goal</button>
            {stops.length > 1 && <button type="button" className="lg-button" onClick={() => setMoving({})}><Icon name="move" /> Move money</button>}
            {goal <= 0 && <span className="lg-status is-warn">Set a goal to see what is left</span>}
            {left < 0 && goal > 0 && <span className="lg-status is-bad">{$(-left)} over the goal</span>}
            {left === 0 && goal > 0 && <span className="lg-status is-ok">Exactly on the goal</span>}
          </div>
        )}
      </section>

      <div className="section-head">
        <h2>Stops</h2>
        <button type="button" className="lg-button is-primary lg-touch" onClick={() => setAdding(-1)}><Icon name="plus" /> Add a stop</button>
      </div>

      {stops.length > 1 && <p className="lg-hint on-computer">Drag one stop onto another to move money between them.</p>}
      {!stops.length && <p className="lead">Add the first place you'll stay and what you want to spend there.</p>}
      {stops.length > 0 && (
        <ul className="lg-list lg-sortable route" ref={list}>
          {stops.map((stop, i) => {
            const n = m.nights(stop.startDate, stop.endDate);
            const gone = m.sum(m.stopIds(stop).map((id) => spent?.get(id) ?? 0));
            const tone = m.stopTone(stop, i);
            const issues = m.stopIssues(stop, stops[i - 1], bounds);
            return (
              <li key={stop.id} data-tone={tone} className={dragged && dragged !== stop.id ? "can-drop" : undefined} style={{ "--line": "var(--tone)" } as CSSProperties}
                onDragOver={(e) => dragged && e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (dragged && dragged !== stop.id) setMoving({ from: dragged, to: stop.id }); setDragged(undefined); }}>
                <div className="leg">
                  <Icon name="travel" />
                  <span>{leg(stop, i)}</span>
                  <button type="button" className="lg-button is-icon is-quiet add-here" aria-label={`Add a stop before ${stop.name}`} onClick={() => setAdding(i)}><Icon name="plus" /></button>
                  <MoneyInput value={stop.arrivalCost} currency={currency} label={`Travel cost, ${leg(stop, i)}`} onSave={(arrivalCost) => patch(stop.id, { arrivalCost })} />
                </div>
                <div className="stop" draggable={stops.length > 1}
                  // Typing, menus and the reorder handle keep their own pointer.
                  onPointerDown={(e) => { e.currentTarget.draggable = stops.length > 1 && !(e.target as Element).closest("input, button, .lg-menu"); }}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", stop.name); setDragged(stop.id); }}
                  onDragEnd={() => setDragged(undefined)}>
                  <StopIcon name={stop.name} tone={tone} />
                  <a className="stop-name" href={`${base}/${stop.id}`}>
                    <b>{stop.name}</b>
                    <span className="facts">
                      {stop.startDate && <span>{m.formatRange(stop.startDate, stop.endDate)}</span>}
                      {n > 0 && <span>{n} {n === 1 ? "night" : "nights"}, {$(Math.round(stop.amount / n))} a night</span>}
                      {gone > 0 && <span className={gone > stop.amount ? "is-over" : ""}>{$(m.cents(gone))} spent</span>}
                      {!stop.startDate && !gone && <span>Split this budget</span>}
                    </span>
                  </a>
                  <MoneyInput value={stop.amount} currency={currency} label={`Budget for ${stop.name}`} onSave={(amount) => patch(stop.id, { amount })} />
                  <Menu label={`More for ${stop.name}`}>
                    <a href={`${base}/${stop.id}`}><Icon name="split" /> Split budget</a>
                    <button type="button" onClick={() => setEditing(stop)}><Icon name="edit" /> Edit stop</button>
                    {stops.length > 1 && <button type="button" onClick={() => setMoving({ from: stop.id })}><Icon name="move" /> Move money</button>}
                    <hr />
                    <button type="button" className="is-danger" onClick={() => onChange(stops.filter((s) => s.id !== stop.id), `${stop.name} deleted`)}><Icon name="trash" /> Delete stop</button>
                  </Menu>
                  <button type="button" data-grip="" aria-label={`Reorder ${stop.name}. Hold Alt and press an arrow key.`} />
                </div>
                {issues.length > 0 && <div className="issues">{issues.map((x) => <span key={x} className="lg-status is-warn">{x}</span>)}</div>}
              </li>
            );
          })}
          {onReturnCost && (
            <li data-fixed="" className="way-home">
              <div className="leg">
                <Icon name="home" />
                <span>Getting home</span>
                <button type="button" className="lg-button is-icon is-quiet add-here" aria-label={`Add a stop after ${stops.at(-1)!.name}`} onClick={() => setAdding(stops.length)}><Icon name="plus" /></button>
                <MoneyInput value={returnCost ?? 0} currency={currency} label="Travel cost, getting home" onSave={onReturnCost} />
              </div>
            </li>
          )}
        </ul>
      )}

      {(adding !== undefined || editing) && (
        <StopDialog stop={editing} tone={editing ? m.stopTone(editing, stops.indexOf(editing)) : m.freeTone(stops)} bounds={bounds} spare={left} currency={currency}
          others={stops.filter((x) => x.id !== editing?.id)}
          // Between two stops, the free days are the likely ones.
          openAt={adding !== undefined && adding >= 0 ? stops[adding - 1]?.endDate || stops[adding]?.startDate : stops.at(-1)?.endDate}
          onClose={() => { setAdding(undefined); setEditing(undefined); }}
          onSave={(s) => {
            const toned: Stop[] = stops.map((x, i) => ({ ...x, tone: m.stopTone(x, i) }));
            onChange(editing ? toned.map((x) => (x.id === s.id ? s : x))
              : adding !== undefined && adding >= 0 ? toned.toSpliced(adding, 0, s) : m.insertStop(toned, s));
          }} />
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
