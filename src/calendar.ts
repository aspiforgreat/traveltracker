import type { Stop } from "../shared/types";
import { stopTone } from "./model";

const DAY = 86_400_000;
const time = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const addDays = (iso: string, n: number) => new Date(time(iso) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((time(to) - time(from)) / DAY);

export const monthOf = (iso: string) => iso.slice(0, 7);
export const addMonths = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const names = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const monthName = (month: string) => names.format(new Date(`${month}-01T00:00:00Z`));

/** The weeks of a month, Monday first, with "" for days that belong to another month. */
export function weeksOf(month: string): string[][] {
  const first = `${month}-01`;
  const lead = (new Date(time(first)).getUTCDay() + 6) % 7;
  const cells: string[] = Array(lead).fill("");
  for (let d = first; monthOf(d) === month; d = addDays(d, 1)) cells.push(d);
  while (cells.length % 7) cells.push("");
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export const endOf = (s: Stop) => (s.endDate && s.endDate >= s.startDate ? s.endDate : s.startDate);

export interface Bar { stop: Stop; tone: string; left: number; right: number; lane: number; starts: boolean; ends: boolean }

/** Where each stop sits in one week, in columns 0 to 7. Arrival and departure days are shared. */
export function barsIn(week: string[], stops: Stop[]): Bar[] {
  const days = week.filter(Boolean);
  const first = days[0], last = days.at(-1)!;
  const bars: Bar[] = [];
  stops.forEach((stop, i) => {
    const start = stop.startDate, end = endOf(stop);
    if (!start || start > last || end < first) return;
    const starts = start >= first, ends = end <= last;
    const from = week.indexOf(starts ? start : first), to = week.indexOf(ends ? end : last);
    const single = start === end;
    bars.push({
      stop, tone: stopTone(stop, i), starts, ends, lane: 0,
      left: from + (single ? 0.1 : starts ? 0.5 : 0),
      right: to + (single ? 0.9 : ends ? 0.5 : 1),
    });
  });
  const lanes: number[] = [];
  for (const bar of bars.sort((a, b) => a.left - b.left || a.right - b.right)) {
    const free = lanes.findIndex((edge) => edge <= bar.left);
    bar.lane = free < 0 ? lanes.length : free;
    lanes[bar.lane] = bar.right;
  }
  return bars;
}

export type Grab = "move" | "start" | "end";

/** Dated stops in date order; stops without dates keep their places. */
export function byDate(stops: Stop[]): Stop[] {
  const toned = stops.map((s, i) => ({ ...s, tone: stopTone(s, i) }));
  const dated = toned.filter((s) => s.startDate).sort((a, b) => a.startDate.localeCompare(b.startDate));
  let next = 0;
  return toned.map((s) => (s.startDate ? dated[next++] : s));
}

/**
 * Move a stop, or one end of it, by a number of days. Resizing takes along a
 * neighbour that arrived or left on that same day.
 */
export function shiftStop(stops: Stop[], id: string, grab: Grab, by: number): Stop[] {
  const stop = stops.find((s) => s.id === id);
  if (!stop?.startDate || !by) return stops;
  const start = stop.startDate, end = endOf(stop);
  let startDate = grab === "end" ? start : addDays(start, by);
  let endDate = grab === "start" ? end : addDays(end, by);
  if (grab === "start" && startDate > end) startDate = end;
  if (grab === "end" && endDate < start) endDate = start;
  return byDate(stops.map((s) => {
    if (s.id === id) return { ...s, startDate, endDate };
    if (grab === "start" && start !== end && s.startDate && endOf(s) === start)
      return { ...s, endDate: startDate > s.startDate ? startDate : s.startDate };
    if (grab === "end" && start !== end && s.startDate === end)
      return { ...s, startDate: endDate < endOf(s) ? endDate : endOf(s) };
    return s;
  }));
}

export const stopsOn = (stops: Stop[], date: string) => stops.filter((s) => s.startDate && s.startDate <= date && date <= endOf(s));
