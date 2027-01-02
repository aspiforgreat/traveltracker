import { useEffect, useRef, useState } from "react";

/** Over a stop the money goes to it; between two stops the carried one moves there. */
export interface StopDrag { from: string; over?: string; at?: number; x: number; y: number; touch: boolean }

const feel = (touch: boolean, sound: "tick" | "pop") => {
  if (touch) navigator.vibrate?.(sound === "pop" ? 14 : 6);
  window.LiquidGlass?.sound[sound]();
};

/** Let the card glide to where it ends up, instead of vanishing under the finger. */
function fly(to: { x: number; y: number } | undefined) {
  const card = document.querySelector<HTMLElement>(".carry");
  if (!card || !to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ghost = card.cloneNode(true) as HTMLElement;
  ghost.classList.add("is-landing");
  document.body.append(ghost);
  ghost.animate([{ translate: card.style.translate, scale: 1, opacity: 1 }, { translate: `${to.x}px ${to.y}px`, scale: 0.4, opacity: 0 }],
    { duration: 260, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" }).finished.finally(() => ghost.remove());
}

/**
 * Pick a stop up by its letter or its row. A mouse, and a finger on the letter,
 * start after a small movement; a finger elsewhere has to hold still first, so
 * that swiping over a stop still scrolls.
 */
export function useStopDrag(onDrop: (from: string, to: string) => void, onMove: (from: string, at: number) => void) {
  const [drag, setDrag] = useState<StopDrag>();
  const stop = useRef<() => void>(undefined);
  const dragged = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  const start = (e: PointerEvent, from: string, list: Element) => {
    dragged.current = false;
    if (e.button !== 0 || (e.target as Element).closest("input, button, .lg-menu")) return;
    const touch = e.pointerType === "touch";
    // The letter is a handle: nothing scrolls from it, so no need to wait.
    const handle = !!(e.target as Element).closest(".lg-appicon");
    const origin = { x: e.clientX, y: e.clientY };
    let now: StopDrag = { from, x: origin.x, y: origin.y, touch };
    let live = false;

    const rows = () => [...list.querySelectorAll<HTMLElement>(":scope > li[data-stop]")];
    // The stop's own line takes money. The travel legs around it are the gaps between stops.
    const under = (): { over?: string; at?: number } => {
      const li = document.elementFromPoint(now.x, now.y)?.closest("li");
      if (!li || li.parentElement !== list) return {};
      const all = rows(), own = all.findIndex((r) => r.dataset.stop === from), i = all.indexOf(li);
      let at = all.length;
      if (i >= 0) {
        const line = li.querySelector(".stop")!.getBoundingClientRect();
        if (now.y >= line.top - 6 && now.y <= line.bottom + 6) return i === own ? {} : { over: li.dataset.stop };
        at = now.y < line.top ? i : i + 1;
      }
      return at === own || at === own + 1 ? {} : { at };
    };
    const show = () => {
      const next = under();
      if (next.over !== now.over || next.at !== now.at) { if (next.over || next.at !== undefined) feel(touch, "tick"); }
      now = { ...now, over: next.over, at: next.at };
      setDrag(now);
    };
    let frame = 0;
    const scroll = () => {
      const edge = 90;
      const by = now.y < edge ? now.y - edge : now.y > innerHeight - edge ? now.y - (innerHeight - edge) : 0;
      if (by) { scrollBy(0, by / 6); show(); }
      frame = requestAnimationFrame(scroll);
    };
    const lift = () => {
      live = dragged.current = true;
      getSelection()?.removeAllRanges();
      document.body.classList.add("is-carrying");
      feel(touch, "pop");
      show();
      frame = requestAnimationFrame(scroll);
    };
    const hold = touch ? window.setTimeout(lift, 300) : 0;

    const move = (ev: PointerEvent) => {
      now = { ...now, x: ev.clientX, y: ev.clientY };
      const far = Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y);
      if (live) return show();
      if (touch && !handle && far > 8) stop.current?.(); // scrolling, not carrying
      else if ((!touch || handle) && far > 5) lift();
    };
    const home = () => ({ x: origin.x, y: origin.y - (scrollY - scrolled) });
    const scrolled = scrollY;
    const up = () => {
      if (!live) return stop.current?.();
      const { over, at } = under();
      const row = rows().find((r) => r.dataset.stop === over);
      const spot = row?.querySelector(".stop .lg-appicon")?.getBoundingClientRect();
      fly(spot ? { x: spot.x, y: spot.y } : at !== undefined ? { x: now.x, y: now.y } : home());
      stop.current?.();
      if (over) onDrop(from, over);
      else if (at !== undefined) onMove(from, at);
    };
    const cancel = () => { if (live) fly(home()); stop.current?.(); };
    const key = (ev: KeyboardEvent) => ev.key === "Escape" && cancel();
    const still = (ev: TouchEvent) => { if (live) ev.preventDefault(); };

    stop.current = () => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
      removeEventListener("keydown", key);
      removeEventListener("touchmove", still);
      document.body.classList.remove("is-carrying");
      setDrag(undefined);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
    addEventListener("keydown", key);
    addEventListener("touchmove", still, { passive: false });
  };

  /** True once after a drag, so that letting go isn't also a click. */
  const wasDragged = () => dragged.current && !(dragged.current = false);
  return { drag, start, wasDragged };
}
