import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { Stop } from "../shared/types";
import { MoveMoneyDialog, StopDialog } from "./dialogs";
import * as m from "./model";
import { useStopDrag } from "./moneyDrag";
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
  /** Inside a stop, whose own page already shows the budget. */
  nested?: boolean;
}

export const StopIcon = ({ name, tone }: { name: string; tone: string }) => (
  <span className="lg-appicon" data-tone={tone} aria-hidden="true">{m.flag(name) || name.trim().charAt(0).toUpperCase()}</span>
);

export function Plan({ stops, goal, currency, bounds, base, returnCost, onReturnCost, onGoal, onChange, spent, nested }: Props) {
  // The place in the list where a new stop goes; -1 lets its dates decide.
  const [adding, setAdding] = useState<number>();
  const [editing, setEditing] = useState<Stop>();
  const [moving, setMoving] = useState<{ from?: string; to?: string }>();
  const { drag, start, wasDragged } = useStopDrag((from, to) => setMoving({ from, to }), (from, at) => {
    const i = stops.findIndex((s) => s.id === from);
    reorder(i, at > i ? at - 1 : at);
  });
  // What just moved, shown on both stops for a moment.
  const [flash, setFlash] = useState<{ from: string; to: string; amount: number; n: number }>();
  useEffect(() => {
    if (!flash) return;
    const done = setTimeout(() => setFlash(undefined), 1600);
    return () => clearTimeout(done);
  }, [flash]);
  // The library starts sorting from anywhere on a row. Here only the handle sorts;
  // the rest of a stop carries its money.
  const press = useRef<(e: PointerEvent) => void>(undefined);
  press.current = (e) => {
    const on = e.target as Element;
    if (on.closest("[data-grip]")) return;
    const id = on.closest<HTMLElement>(".stop.can-carry")?.closest<HTMLElement>("[data-stop]")?.dataset.stop;
    if (id) start(e, id, list.current!);
    if (!on.closest("button, a, input, select, textarea")) e.stopPropagation();
  };
  const listed = stops.length > 0;
  useEffect(() => {
    const el = list.current;
    const down = (e: PointerEvent) => press.current!(e);
    el?.addEventListener("pointerdown", down, true);
    return () => el?.removeEventListener("pointerdown", down, true);
  }, [listed]);
  const carried = stops.find((s) => s.id === drag?.from);
  const target = stops.find((s) => s.id === drag?.over);
  const gap = drag?.at === undefined ? "" : drag.at === 0 ? "To the start" : drag.at === stops.length ? "To the end"
    : `Between ${stops[drag.at - 1].name} and ${stops[drag.at].name}`;
  const list = useRef<HTMLUListElement>(null);
  const $ = (n: number) => m.money(n, currency);

  const travel = m.legTotal(stops) + (returnCost ?? 0);
  const allocated = m.stopTotal(stops);
  const left = goal - allocated - travel;
  const used = goal > 0 ? Math.round(((allocated + travel) / goal) * 100) : 0;
  const patch = (id: string, change: Partial<Stop>) => onChange(stops.map((s) => (s.id === id ? { ...s, ...change } : s)));

  const reorder = (from: number, to: number) => {
    const next = stops.map((s, i) => ({ ...s, tone: m.stopTone(s, i) }));
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next, `${stops[from].name} moved`);
  };
  useGlassEvent<{ from: number; to: number }>(list, "sort", (e) => {
    e.preventDefault(); // React moves the row, not the library
    reorder(e.detail.from, e.detail.to);
  });

  const fit = () => {
    const next = m.fitToGoal(stops, goal, travel);
    if (next) onChange(next, "Stops now fit the goal");
    else notify("Travel already uses the whole goal. Raise the goal or lower a travel cost first.");
  };
  const leg = (stop: Stop, i: number) => (i ? `${stops[i - 1].name} to ${stop.name}` : `Getting to ${stop.name}`);

  return (
    <>
      {!nested && <section className="lg-card summary" aria-label="Budget">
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
      </section>}

      <div className="section-head">
        <h2>{nested ? "Smaller stops" : "Stops"}</h2>
        <button type="button" className="lg-button is-primary lg-touch" onClick={() => setAdding(-1)}><Icon name="plus" /> Add a stop</button>
      </div>

      {stops.length > 1 && <p className="lg-hint">Drag a stop by its letter: onto another to move money, between two to reorder.</p>}
      {nested && stops.length > 1 && (
        <div className="lg-row">
          <button type="button" className="lg-button" onClick={fit} disabled={left === 0 || goal <= 0}><Icon name="fit" /> Fit to budget</button>
          <button type="button" className="lg-button" onClick={() => setMoving({})}><Icon name="move" /> Move money</button>
        </div>
      )}
      {!stops.length && <p className="lead">{nested ? "Break this stop into places, each with its own budget and dates." : "Add the first place you'll stay and what you want to spend there."}</p>}
      {stops.length > 0 && (
        <ul className="lg-list lg-sortable route" ref={list}>
          {stops.map((stop, i) => {
            const n = m.nights(stop.startDate, stop.endDate);
            const gone = m.sum(m.stopIds(stop).map((id) => spent?.get(id) ?? 0));
            const tone = m.stopTone(stop, i);
            const issues = m.stopIssues(stop, stops[i - 1], bounds);
            return (
              <li key={stop.id} data-tone={tone} data-stop={stop.id} style={{ "--line": "var(--tone)" } as CSSProperties}
                className={drag?.from === stop.id ? "is-source" : drag?.over === stop.id ? "is-target" : undefined}>
                {drag?.at === i && <span className="drop-line" />}
                {drag?.at === stops.length && i === stops.length - 1 && !onReturnCost && <span className="drop-line is-end" />}
                <div className="leg">
                  <Icon name="travel" />
                  <span>{leg(stop, i)}</span>
                  <button type="button" className="lg-button is-icon is-quiet add-here" aria-label={`Add a stop before ${stop.name}`} onClick={() => setAdding(i)}><Icon name="plus" /></button>
                  <MoneyInput value={stop.arrivalCost} currency={currency} label={`Travel cost, ${leg(stop, i)}`} onSave={(arrivalCost) => patch(stop.id, { arrivalCost })} />
                </div>
                <div className={`stop${stops.length > 1 ? " can-carry" : ""}`}
                  onClickCapture={(e) => { if (wasDragged()) { e.preventDefault(); e.stopPropagation(); } }}
                  onContextMenu={(e) => drag && e.preventDefault()}>
                  <StopIcon name={stop.name} tone={tone} />
                  <a className="stop-name" href={`${base}/${stop.id}`} draggable={false}>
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
                {flash && (flash.from === stop.id || flash.to === stop.id) && (
                  <span key={flash.n} className={`moved ${flash.to === stop.id ? "got" : "gave"}`} role="status">
                    {flash.to === stop.id ? "+" : "−"}{$(flash.amount)}
                  </span>
                )}
                {issues.length > 0 && <div className="issues">{issues.map((x) => <span key={x} className="lg-status is-warn">{x}</span>)}</div>}
              </li>
            );
          })}
          {onReturnCost && (
            <li data-fixed="" className="way-home">
              {drag?.at === stops.length && <span className="drop-line" />}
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
      {drag && carried && createPortal(
        <div className={`carry${drag.touch ? " is-touch" : ""}`} style={{ translate: `${drag.x}px ${drag.y}px` }} aria-hidden="true">
          <div className="carry-card lg-glass" data-tone={m.stopTone(target ?? carried, stops.indexOf(target ?? carried))}>
            <StopIcon name={carried.name} tone={m.stopTone(carried, stops.indexOf(carried))} />
            <b>{target ? `${carried.name} → ${target.name}` : carried.name}</b>
            <span>{target ? "Let go to move money" : gap || $(carried.amount)}</span>
          </div>
        </div>, document.body)}
      {moving && (
        <MoveMoneyDialog stops={stops} {...moving} currency={currency} onClose={() => setMoving(undefined)}
          onMove={(from, to, amount) => {
            onChange(
              stops.map((s) => (s.id === from ? { ...s, amount: s.amount - amount } : s.id === to ? { ...s, amount: s.amount + amount } : s)),
              `${$(amount)} moved`,
            );
            if (amount > 0) setFlash({ from, to, amount, n: Date.now() });
          }} />
      )}
    </>
  );
}
