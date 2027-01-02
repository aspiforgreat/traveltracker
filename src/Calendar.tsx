import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { Stop, Trip } from "../shared/types";
import * as c from "./calendar";
import { StopDialog } from "./dialogs";
import * as m from "./model";
import { editTrip } from "./store";
import { Icon } from "./ui";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Weekdays() {
  return <div className="cal-week cal-names" aria-hidden="true">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>;
}

/** Pick a first and a last day on one calendar, the way flights are booked. */
export function RangePicker({ start, end, openAt, stops = [], bounds, onChange }: {
  start: string; end: string; openAt?: string; stops?: Stop[]; bounds?: { startDate: string; endDate: string };
  onChange: (start: string, end: string) => void;
}) {
  const [month, setMonth] = useState(() => c.monthOf(start || openAt || bounds?.startDate || m.today()));
  // The next tap sets the last day only right after a first day was picked.
  const [picking, setPicking] = useState(!!start && !end);
  const [over, setOver] = useState("");
  const pick = (day: string) => {
    if (picking && start && day >= start) {
      onChange(start, day);
      setPicking(false);
    } else {
      onChange(day, "");
      setPicking(true);
    }
    setOver("");
  };
  const last = end || (picking && over > start ? over : "");
  const n = m.nights(start, end);
  return (
    <div className="lg-field range">
      <span className="lg-label">Dates</span>
      <div className="range-ends">
        <span className={!picking || !start ? "is-next" : ""}><small>From</small>{start ? m.formatDay(start) : "Pick a day"}</span>
        <Icon name="travel" />
        <span className={picking && start ? "is-next" : ""}><small>To</small>{end ? m.formatDay(end) : "Pick a day"}</span>
      </div>
      <div className="cal-head">
        <button type="button" className="lg-button is-icon is-quiet" aria-label="Previous month" onClick={() => setMonth(c.addMonths(month, -1))}><Icon name="back" /></button>
        <b>{c.monthName(month)}</b>
        <button type="button" className="lg-button is-icon is-quiet next" aria-label="Next month" onClick={() => setMonth(c.addMonths(month, 1))}><Icon name="back" /></button>
      </div>
      <Weekdays />
      {c.weeksOf(month).map((week, i) => (
        <div className="cal-week" key={i}>
          {week.map((day, j) => {
            if (!day) return <span key={j} />;
            const here = c.stopsOn(stops, day);
            const inside = start && last && day > start && day < last;
            const edge = day === start ? "is-from" : day === last ? "is-to" : "";
            const outside = bounds?.startDate && (day < bounds.startDate || (bounds.endDate && day > bounds.endDate));
            return (
              <button key={day} type="button" className={`range-day ${edge} ${inside ? "is-inside" : ""} ${outside ? "is-outside" : ""}`}
                aria-pressed={!!edge} aria-label={`${m.formatDay(day)}${here.length ? `, ${here.map((s) => s.name).join(" and ")}` : ""}`}
                onClick={() => pick(day)} onPointerEnter={() => setOver(day)}>
                {Number(day.slice(8))}
                <span className="dots">{here.slice(0, 3).map((s) => <i key={s.id} className="dot" data-tone={m.stopTone(s, stops.indexOf(s))} />)}</span>
              </button>
            );
          })}
        </div>
      ))}
      <div className="lg-row range-foot">
        <span className="lg-hint">{n > 0 ? `${n} ${n === 1 ? "night" : "nights"}` : picking ? "Now pick the last day." : "Dates are optional."}</span>
        {start && <button type="button" className="lg-button is-small is-quiet" onClick={() => { onChange("", ""); setPicking(false); }}>Clear dates</button>}
      </div>
    </div>
  );
}

interface Drag { id: string; grab: c.Grab; from: string; by: number }

/** Where you are on which day. Stops can be dragged, stretched and added here. */
export function Calendar({ trip, path = [], inside, small }: {
  trip: Trip;
  /** With a stop, a small calendar of it and the stops right before and after. */
  path?: string[];
  /** With a stop's path, the smaller stops inside it instead. */
  inside?: boolean;
  /** Beside other things: only the weeks in use, and no extra months. */
  small?: boolean;
}) {
  const focus = inside ? undefined : path.at(-1);
  const up = inside ? path : path.slice(0, -1);
  const compact = small || path.length > 0;
  const parent = up.length ? m.findStop(trip.stops, up) : undefined;
  const level = parent?.children ?? trip.stops;
  const around = parent?.startDate ? parent : trip;
  const [drag, setDrag] = useState<Drag>();
  const [picked, setPicked] = useState<{ start: string; end?: string }>();
  const [placing, setPlacing] = useState<string>();
  const [dialog, setDialog] = useState<{ stop?: Stop; start?: string; end?: string }>();
  const [extra, setExtra] = useState({ before: 0, after: 0 });
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);

  const stops = drag ? c.shiftStop(level, drag.id, drag.grab, drag.by) : level;
  const edit = (fn: (list: Stop[]) => Stop[], message?: string) =>
    editTrip(trip.id, (t) => ({ ...t, stops: m.editStops(t.stops, up, fn) }), message);
  // The stop in hand with its neighbours in time, or in the list when it has no dates yet.
  const here = level.find((s) => s.id === focus);
  const row = here?.startDate ? c.byDate(level).filter((s) => s.startDate) : level;
  const at0 = row.findIndex((s) => s.id === focus);
  const near = focus ? row.slice(Math.max(0, at0 - 1), at0 + 2) : level;
  const nearIds = new Set(near.map((s) => s.id));
  // Months come from what is saved, so the page doesn't shift under a drag.
  const used = near.flatMap((s) => (s.startDate ? [s.startDate, c.endOf(s)] : []));
  // Without dates of their own, stops open where the stop or trip around them is.
  const dates = [...(focus && used.length ? [] : [around.startDate, around.endDate]), ...used].filter(Boolean).sort();
  const firstMonth = c.addMonths(c.monthOf(dates[0] ?? m.today()), -extra.before);
  const lastMonth = c.addMonths(c.monthOf(dates.at(-1) ?? m.today()), extra.after);
  const months: string[] = [];
  for (let x = firstMonth; x <= lastMonth && months.length < 36; x = c.addMonths(x, 1)) months.push(x);

  const save = (next: Stop[], name: string) => edit(() => next, `${name} moved`);
  const dayAt = (x: number, y: number) =>
    document.elementsFromPoint(x, y).map((el) => (el as HTMLElement).dataset?.date).find(Boolean);

  const grab = (e: ReactPointerEvent, s: Stop, what: c.Grab) => {
    e.stopPropagation();
    // A finger on a stop may only be scrolling: it has to hold still first. The ends drag at once.
    let held = !(e.pointerType === "touch" && what === "move");
    if (held) e.preventDefault();
    const { clientX: x, clientY: y } = e;
    const from = dayAt(e.clientX, e.clientY);
    if (!from) return;
    moved.current = false;
    let by = 0;
    const hold = held ? 0 : window.setTimeout(() => {
      held = true;
      moved.current = true; // letting go is not a tap
      navigator.vibrate?.(10);
      setDrag({ id: s.id, grab: what, from, by: 0 });
    }, 300);
    const still = (ev: TouchEvent) => { if (held) ev.preventDefault(); };
    const move = (ev: PointerEvent) => {
      if (!held) {
        if (Math.hypot(ev.clientX - x, ev.clientY - y) > 8) stop.current?.();
        return;
      }
      const to = dayAt(ev.clientX, ev.clientY);
      if (!to) return;
      by = c.daysBetween(from, to);
      if (by) moved.current = true;
      setDrag({ id: s.id, grab: what, from, by });
    };
    const done = (ev: Event) => {
      stop.current?.();
      setDrag(undefined);
      if (ev.type === "pointerup" && by) save(c.shiftStop(level, s.id, what, by), s.name);
    };
    stop.current = () => {
      clearTimeout(hold);
      removeEventListener("touchmove", still);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", done);
      removeEventListener("pointercancel", done);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", done);
    addEventListener("pointercancel", done);
    addEventListener("touchmove", still, { passive: false });
  };

  const pick = (day: string) => {
    if (!picked || picked.end || day < picked.start) return setPicked({ start: day });
    const range = { start: picked.start, end: day };
    if (placing) {
      const name = level.find((s) => s.id === placing)?.name ?? "Stop";
      edit((list) => c.byDate(list.map((s) => (s.id === placing ? { ...s, startDate: range.start, endDate: range.end } : s))), `${name} added to the calendar`);
      setPlacing(undefined);
      setPicked(undefined);
    } else setPicked(range);
  };

  const now = m.today();
  const today = focus ? [] : c.stopsOn(level, now);
  const undated = level.filter((s) => !s.startDate && (!focus || s.id === focus));
  const at = picked && !picked.end ? c.stopsOn(level, picked.start) : [];
  const goal = parent ? parent.amount : trip.budget;
  const spare = goal - m.stopTotal(level) - m.legTotal(level) - (parent ? 0 : trip.returnCost);
  const placingName = level.find((s) => s.id === placing)?.name;
  const tone = (s: Stop) => m.stopTone(s, level.findIndex((x) => x.id === s.id));
  // The small calendar keeps to the weeks these stops touch.
  const from = dates[0], to = dates.at(-1);
  const wanted = (week: string[]) => !compact || !from || week.some((d) => d && d >= from && d <= to!);
  const shownStops = focus ? stops.map((s) => ({ ...s, tone: tone(s) })).filter((s) => nearIds.has(s.id)) : stops;

  return (
    <div className={`cal ${compact ? "is-small" : ""}`} ref={root}>
      {today.length > 0 && <p className="lg-status is-ok">Today you're in {today.map((s) => s.name).join(", then ")}</p>}
      {!compact && <p className="lg-hint">{matchMedia("(pointer: coarse)").matches ? "Hold a stop to move it" : "Drag a stop to move it"}, or drag its ends to change how long you stay. Tap two free days to add one.</p>}
      {undated.length > 0 && (
        <div className="lg-row" role="group" aria-label="Stops without dates">
          <span className="lg-label">No dates yet</span>
          {undated.map((s) => (
            <button key={s.id} type="button" className="lg-chip" aria-pressed={placing === s.id} data-tone={tone(s)}
              onClick={() => { setPlacing(placing === s.id ? undefined : s.id); setPicked(undefined); }}>{s.name}</button>
          ))}
        </div>
      )}
      {!compact && <button type="button" className="lg-button is-small is-quiet" onClick={() => setExtra({ ...extra, before: extra.before + 1 })}>Show an earlier month</button>}
      {months.map((month) => (
        <section key={month}>
          <h3>{c.monthName(month)}</h3>
          <Weekdays />
          {c.weeksOf(month).filter(wanted).map((week, i) => {
            const bars = c.barsIn(week, shownStops);
            const lanes = Math.max(1, ...bars.map((b) => b.lane + 1));
            return (
              <div className="cal-week cal-row" key={i} style={{ "--lanes": lanes } as CSSProperties}>
                {week.map((day, j) => {
                  if (!day) return <span key={j} />;
                  const chosen = picked && day >= picked.start && day <= (picked.end ?? picked.start);
                  const outside = around.startDate && (day < around.startDate || (around.endDate && day > around.endDate));
                  return (
                    <button key={day} type="button" data-date={day} style={{ gridColumn: j + 1 }}
                      className={`cal-day ${day === now ? "is-today" : ""} ${chosen ? "is-chosen" : ""} ${outside ? "is-outside" : ""}`}
                      aria-label={`${m.formatDay(day)}, ${c.stopsOn(shownStops, day).map((s) => s.name).join(" and ") || "free"}`} onClick={() => pick(day)}>
                      {Number(day.slice(8))}
                    </button>
                  );
                })}
                {bars.map((b) => (
                  <div key={b.stop.id} data-tone={b.tone} className={`cal-bar ${b.starts ? "starts" : ""} ${b.ends ? "ends" : ""} ${drag?.id === b.stop.id ? "is-held" : ""} ${focus && b.stop.id !== focus ? "is-aside" : ""}`}
                    style={{ left: `${(b.left / 7) * 100}%`, width: `${((b.right - b.left) / 7) * 100}%`, "--lane": b.lane } as CSSProperties}>
                    {b.starts && <i className="cal-grip is-start" aria-hidden="true" onPointerDown={(e) => grab(e, b.stop, "start")} />}
                    <button type="button" className="cal-name"
                      aria-label={`${b.stop.name}, ${m.formatRange(b.stop.startDate, c.endOf(b.stop))}. Arrows move it, Shift with arrows changes the last day, Enter edits.`}
                      onPointerDown={(e) => grab(e, b.stop, "move")}
                      onClick={() => { if (!moved.current) setDialog({ stop: b.stop }); moved.current = false; }}
                      onKeyDown={(e) => {
                        const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
                        if (!by) return;
                        e.preventDefault();
                        save(c.shiftStop(level, b.stop.id, e.shiftKey ? "end" : "move", by), b.stop.name);
                      }}>
                      {b.stop.name}
                    </button>
                    {b.ends && <i className="cal-grip is-end" aria-hidden="true" onPointerDown={(e) => grab(e, b.stop, "end")} />}
                  </div>
                ))}
              </div>
            );
          })}
        </section>
      ))}
      {!compact && <button type="button" className="lg-button is-small is-quiet" onClick={() => setExtra({ ...extra, after: extra.after + 1 })}>Show a later month</button>}

      {(picked || placing) && (
        <div className="cal-pick lg-glass" role="status">
          <span>
            {placing ? (picked ? `Now the last day for ${placingName}` : `Tap the first day for ${placingName}`)
              : picked!.end ? m.formatRange(picked!.start, picked!.end)
                : `${m.formatDay(picked!.start)}: ${at.length ? `in ${at.map((s) => s.name).join(", then ")}` : "nothing planned"}`}
          </span>
          {!placing && <button type="button" className="lg-button is-small is-primary" onClick={() => setDialog({ start: picked!.start, end: picked!.end ?? picked!.start })}><Icon name="plus" /> Add a stop</button>}
          <button type="button" className="lg-button is-small is-quiet" onClick={() => { setPicked(undefined); setPlacing(undefined); }}>Cancel</button>
        </div>
      )}

      {dialog && (
        <StopDialog stop={dialog.stop} dates={dialog.start ? { startDate: dialog.start, endDate: dialog.end! } : undefined}
          tone={dialog.stop ? tone(dialog.stop) : m.freeTone(level)}
          bounds={around} others={level.filter((x) => x.id !== dialog.stop?.id)} spare={spare} currency={trip.currency}
          onClose={() => { setDialog(undefined); setPicked(undefined); }}
          onSave={(s) => edit((list) => {
            const toned: Stop[] = list.map((x, i) => ({ ...x, tone: m.stopTone(x, i) }));
            return dialog.stop ? c.byDate(toned.map((x) => (x.id === s.id ? s : x))) : m.insertStop(toned, s);
          })} />
      )}
    </div>
  );
}
