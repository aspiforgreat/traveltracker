import { useRef, useState } from "react";
import { money } from "./model";

export interface Segment { id: string; name: string; value: number; tone: string }

/**
 * The budget as a line on a transit map: one stretch per item, as long as its
 * share of the money, with a knob between each pair. Dragging a knob moves
 * money from one neighbour to the other, so the total holds. Built from the
 * design library's tokens, which has no component for it.
 */
export function RouteBar({ segments, fixed, spare, currency, onChange }: {
  segments: Segment[];
  /** Money that can't be dragged, such as travel. */
  fixed?: { name: string; value: number };
  /** Unallocated money after the last item; dragging the last knob uses it. */
  spare?: number;
  currency: string;
  onChange: (values: number[]) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number[] | null>(null);
  const live = useRef<number[] | null>(null);
  const hasSpare = spare !== undefined && spare > 0;
  const base = [...segments.map((s) => s.value), ...(hasSpare ? [spare] : [])];
  const values = drag ?? base;
  const total = base.reduce((a, b) => a + b, 0) + (fixed?.value ?? 0);
  if (total <= 0) return null;

  const pct = (n: number) => (n / total) * 100;
  const shift = (from: number[], i: number, by: number) => {
    const d = Math.round(Math.max(-from[i], Math.min(from[i + 1], by)));
    return from.map((v, j) => (j === i ? v + d : j === i + 1 ? v - d : v));
  };
  const finish = (next: number[]) => onChange(next.slice(0, segments.length));
  const nameOf = (i: number) => segments[i]?.name ?? "what's left";
  const step = Math.max(1, Math.round(total / 100));

  let at = pct(fixed?.value ?? 0);
  const knobs = values.slice(0, -1).map((v) => (at += pct(v)));

  return (
    <div className="routebar">
      <div className="routebar-track" ref={track}>
        {fixed && fixed.value > 0 && (
          <div className="seg is-travel" style={{ width: `${pct(fixed.value)}%` }} title={`${fixed.name}: ${money(fixed.value, currency)}`} />
        )}
        {segments.map((s, i) => (
          <div key={s.id} className="seg" data-tone={s.tone} style={{ width: `${pct(values[i])}%` }} title={`${s.name}: ${money(values[i], currency)}`}>
            <span>{s.name}</span>
          </div>
        ))}
        {hasSpare && <div className="seg is-spare" style={{ width: `${pct(values.at(-1)!)}%` }} title={`Left: ${money(values.at(-1)!, currency)}`} />}
        {knobs.map((x, i) => (
          <button
            key={i}
            type="button"
            className="knob"
            style={{ left: `${x}%` }}
            role="slider"
            aria-label={`Move money between ${nameOf(i)} and ${nameOf(i + 1)}`}
            aria-valuemin={0}
            aria-valuemax={values[i] + values[i + 1]}
            aria-valuenow={values[i]}
            aria-valuetext={`${nameOf(i)} ${money(values[i], currency)}, ${nameOf(i + 1)} ${money(values[i + 1], currency)}`}
            onPointerDown={(e) => {
              if (e.button) return;
              const startX = e.clientX;
              const from = values;
              const width = track.current!.offsetWidth;
              const el = e.currentTarget;
              el.setPointerCapture(e.pointerId);
              window.LiquidGlass?.sound.pop();
              const move = (ev: PointerEvent) => {
                live.current = shift(from, i, ((ev.clientX - startX) / width) * total);
                setDrag(live.current);
              };
              const end = (ev: Event) => {
                el.removeEventListener("pointermove", move);
                el.removeEventListener("pointerup", end);
                el.removeEventListener("pointercancel", end);
                if (ev.type === "pointerup" && live.current?.some((v, j) => v !== from[j])) finish(live.current);
                live.current = null;
                setDrag(null);
              };
              el.addEventListener("pointermove", move);
              el.addEventListener("pointerup", end);
              el.addEventListener("pointercancel", end);
            }}
            onKeyDown={(e) => {
              const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
              if (!dir) return;
              e.preventDefault();
              finish(shift(values, i, dir * step));
            }}
          />
        ))}
      </div>
      {knobs.length > 0 && (
        <p className="lg-hint lg-num">
          {(drag && segments.map((s, i) => (drag[i] !== base[i] ? `${s.name} ${money(drag[i], currency)}` : "")).filter(Boolean).join(", "))
            || "Drag a knob to move money between neighbours."}
        </p>
      )}
    </div>
  );
}
