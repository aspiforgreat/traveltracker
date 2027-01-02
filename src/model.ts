import type { Category, Stop, Trip } from "../shared/types";

export const uid = () => crypto.randomUUID();
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Split a whole amount by weight so that the parts always add up exactly. */
export function distribute(total: number, weights: number[]): number[] {
  const whole = Math.max(0, Math.round(total));
  const all = sum(weights);
  if (!weights.length) return [];
  const exact = weights.map((w) => (all > 0 ? (w / all) * whole : whole / weights.length));
  const parts = exact.map(Math.floor);
  const byRemainder = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r);
  let left = whole - sum(parts);
  for (const { i } of byRemainder) {
    if (left-- <= 0) break;
    parts[i]++;
  }
  return parts;
}

export const legTotal = (stops: Stop[]) => sum(stops.map((s) => s.arrivalCost));
export const stopTotal = (stops: Stop[]) => sum(stops.map((s) => s.amount));

/** Scale stops so that, with travel, they use the goal exactly. Null if travel leaves nothing. */
export function fitToGoal(stops: Stop[], goal: number, travel: number): Stop[] | null {
  const available = Math.round(goal - travel);
  if (available <= 0 || !stops.length) return null;
  const amounts = distribute(available, stops.map((s) => s.amount));
  return stops.map((s, i) => ({ ...s, amount: amounts[i] }));
}

/** What the smaller stops inside a stop take, travel between them included. */
export const inSmallerStops = (stop: Stop) => stopTotal(stop.children) + legTotal(stop.children);
/** What is left of a stop for its categories, so that nothing is counted twice. */
export const forCategories = (stop: Stop) => Math.max(0, stop.amount - inSmallerStops(stop));
export const categoryAmounts = (stop: Stop) =>
  distribute(forCategories(stop), stop.categories.map((c) => c.share));

/** Read what people type or paste: "1200", "1,200", "€1.200,50", "12,5". Null if it isn't an amount. */
export function parseAmount(text: string): number | null {
  const s = text.replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s) || s.startsWith("-")) return null;
  const mark = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const decimals = mark < 0 ? 0 : s.length - mark - 1;
  // Three digits after the last mark are thousands, unless both marks are used.
  const both = s.includes(".") && s.includes(",");
  const whole = mark < 0 || (decimals === 3 && !both) || (s.split(s[mark]).length > 2);
  const n = Number(whole ? s.replace(/[.,]/g, "") : `${s.slice(0, mark).replace(/[.,]/g, "")}.${s.slice(mark + 1)}`);
  return Number.isFinite(n) && n < 1e10 ? n : null;
}

/** A stop after one of its categories gets a new amount. */
export function withCategoryAmount(stop: Stop, index: number, amount: number): Stop {
  const grown = inSmallerStops(stop) + amount;
  // Nothing else can absorb the change, so the budget of the stop follows.
  if (stop.categories.length === 1) return { ...stop, amount: grown };
  if (forCategories(stop) <= 0)
    return { ...stop, amount: grown, categories: stop.categories.map((c, i) => ({ ...c, share: i === index ? 1 : 0 })) };
  return { ...stop, categories: setCategoryAmount(stop, index, amount) };
}

/** Give one category a new amount; the others absorb the change in proportion. */
export function setCategoryAmount(stop: Stop, index: number, amount: number): Category[] {
  const share = Math.min(1, Math.max(0, amount / forCategories(stop)));
  const others = 1 - stop.categories[index].share;
  return stop.categories.map((c, i) => ({
    ...c,
    share:
      i === index
        ? share
        : others > 0
          ? (c.share / others) * (1 - share)
          : (1 - share) / (stop.categories.length - 1),
  }));
}

export function addCategory(categories: Category[], name: string): Category[] {
  const share = 1 / (categories.length + 1);
  return [...categories.map((c) => ({ ...c, share: c.share * (1 - share) })), { id: uid(), name, share }];
}

export function removeCategory(categories: Category[], id: string): Category[] {
  const rest = categories.filter((c) => c.id !== id);
  const total = sum(rest.map((c) => c.share));
  return rest.map((c) => ({ ...c, share: total > 0 ? c.share / total : 1 / rest.length }));
}

export const TRAVEL = "Travel between stops";
export const UNSORTED = "Not split yet";

/** Planned money per category over a whole trip, counting every amount once. */
export function plannedByCategory(stops: Stop[], returnCost = 0): Map<string, number> {
  const out = new Map<string, number>();
  const add = (name: string, n: number) => n > 0 && out.set(name, (out.get(name) ?? 0) + n);
  const visit = (stop: Stop) => {
    add(TRAVEL, legTotal(stop.children));
    stop.children.forEach(visit);
    const rest = forCategories(stop);
    if (stop.categories.length) {
      const amounts = categoryAmounts(stop);
      stop.categories.forEach((c, i) => add(c.name, amounts[i]));
    } else add(UNSORTED, rest);
  };
  stops.forEach(visit);
  add(TRAVEL, legTotal(stops) + returnCost);
  // Real categories first, the catch-alls last.
  const rank = (name: string) => (name === UNSORTED ? 2 : name === TRAVEL ? 1 : 0);
  return new Map([...out].sort(([a], [b]) => rank(a) - rank(b)));
}

export function findStop(stops: Stop[], path: string[]): Stop | undefined {
  const stop = stops.find((s) => s.id === path[0]);
  return stop && path.length > 1 ? findStop(stop.children, path.slice(1)) : stop;
}

/** A stop's id and those of every stop inside it. */
export const stopIds = (stop: Stop): string[] => [stop.id, ...stop.children.flatMap(stopIds)];
/** Every stop, each followed by the ones inside it. */
export const flatStops = (stops: Stop[], depth = 0): { stop: Stop; depth: number }[] =>
  stops.flatMap((stop) => [{ stop, depth }, ...flatStops(stop.children, depth + 1)]);

export interface Travel {
  /** The stop this leg arrives at, or "" for the way home. */
  id: string;
  path: string[];
  label: string;
  amount: number;
  date: string;
}
/**
 * Travel costs typed into the plan. They count as money spent from there, so
 * they are never entered a second time as expenses.
 */
export function travelCosts(stops: Stop[], home?: { amount: number; date: string }, path: string[] = []): Travel[] {
  const legs = stops.flatMap((s, i) => [
    ...(s.arrivalCost > 0 ? [{ id: s.id, path: [...path, s.id], label: i ? `${stops[i - 1].name} to ${s.name}` : `Getting to ${s.name}`, amount: s.arrivalCost, date: s.startDate }] : []),
    ...travelCosts(s.children, undefined, [...path, s.id]),
  ]);
  return home && home.amount > 0 ? [...legs, { id: "", path: [], label: "Getting home", ...home }] : legs;
}
export const tripTravel = (trip: Trip) => travelCosts(trip.stops, { amount: trip.returnCost, date: trip.endDate });
/** Everything spent on a trip: what was logged, and the travel in the plan. */
export const spentOn = (trip: Trip) =>
  cents(sum(trip.expenses.filter((e) => !e.deleted).map((e) => e.amount)) + sum(tripTravel(trip).map((t) => t.amount)));

/** The ids that lead to a stop, from the trip down. */
export function stopPath(stops: Stop[], id: string): string[] {
  for (const s of stops) {
    if (s.id === id) return [id];
    const inside = stopPath(s.children, id);
    if (inside.length) return [s.id, ...inside];
  }
  return [];
}

/** Apply a change to the list of stops at a path ([] is the trip itself). */
export function editStops(stops: Stop[], path: string[], fn: (stops: Stop[]) => Stop[]): Stop[] {
  if (!path.length) return fn(stops);
  return stops.map((s) => (s.id === path[0] ? { ...s, children: editStops(s.children, path.slice(1), fn) } : s));
}

export const editStop = (stops: Stop[], path: string[], fn: (stop: Stop) => Stop) =>
  editStops(stops, path.slice(0, -1), (list) => list.map((s) => (s.id === path.at(-1) ? fn(s) : s)));

/** Place a new stop by date, or at the end when dates don't say. */
export function insertStop(stops: Stop[], stop: Stop): Stop[] {
  const at = stop.startDate ? stops.findIndex((s) => s.startDate > stop.startDate) : -1;
  return at < 0 ? [...stops, stop] : stops.toSpliced(at, 0, stop);
}

/** How many levels of stops inside stops the app offers. */
export const MAX_LEVELS = 8;

/** What looks wrong about a stop, in words. */
export function stopIssues(stop: Stop, before: Stop | undefined, bounds: { startDate: string; endDate: string }): string[] {
  const issues: string[] = [];
  if (stop.startDate && ((bounds.startDate && stop.startDate < bounds.startDate) || (bounds.endDate && (stop.endDate || stop.startDate) > bounds.endDate)))
    issues.push("Outside the dates around it");
  if (before?.endDate && stop.startDate && stop.startDate < before.endDate) issues.push(`Overlaps ${before.name}`);
  if (stop.children.length && inSmallerStops(stop) > stop.amount)
    issues.push("The stops inside cost more");
  return issues;
}

/** Expenses as a file that spreadsheets open. */
export function expensesCsv(trip: Trip): string {
  const names = new Map(flatStops(trip.stops).map(({ stop }) => [stop.id, stop.name]));
  const cell = (v: string | number) => {
    // A leading =, +, - or @ in text would run as a formula.
    const s = typeof v === "string" && /^[=+\-@\t]/.test(v) ? `'${v}` : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const rows = trip.expenses
    .filter((e) => !e.deleted)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, e.note, e.category, names.get(e.stopId) ?? "Whole trip", e.amount, trip.currency, e.paid?.amount ?? e.amount, e.paid?.currency ?? trip.currency]);
  rows.push(...tripTravel(trip).map((t) => [t.date, t.label, TRAVEL, names.get(t.id) ?? "Whole trip", t.amount, trip.currency, t.amount, trip.currency]));
  return [["Date", "What for", "Category", "Stop", "Amount", "Currency", "Paid", "Paid in"], ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
export const nights = (start: string, end: string) => (start && end ? Math.max(0, day(end) - day(start)) : 0);

const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
const short = dateFormat({ day: "numeric", month: "short" });
const long = dateFormat({ day: "numeric", month: "short", year: "numeric" });
export const formatDay = (iso: string) => (iso ? short.format(new Date(`${iso}T00:00:00Z`)) : "");
export function formatRange(start: string, end: string, withYear = false): string {
  if (!start || !end) return formatDay(start || end);
  const f = withYear ? long : short;
  return f.formatRange(new Date(`${start}T00:00:00Z`), new Date(`${end}T00:00:00Z`));
}
export function today(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export const CURRENCIES = ["EUR", "USD", "GBP", "TND", "CHF", "JPY", "AUD", "CAD", "CNY", "INR", "KRW", "MAD", "MXN", "NOK", "PLN", "SEK", "THB", "TRY", "VND", "ZAR"];
export function money(n: number, currency: string): string {
  const cents = !Number.isInteger(n);
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(n);
}
/** Keep sums of decimals such as 0.1 + 0.2 tidy. */
export const cents = (n: number) => Math.round(n * 100) / 100;

const regions = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
const FLAGS = new Map<string, string>();
for (let a = 65; a <= 90; a++)
  for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    const name = regions.of(code)?.toLowerCase();
    if (name && !FLAGS.has(name)) FLAGS.set(name, String.fromCodePoint(a + 127397, b + 127397));
  }
for (const [alias, name] of [["usa", "united states"], ["uk", "united kingdom"], ["turkey", "türkiye"], ["czech republic", "czechia"]])
  if (FLAGS.has(name)) FLAGS.set(alias, FLAGS.get(name)!);
/** A flag when the name is a country, or ends in one: "Kyoto, Japan". */
export const flag = (name: string) => {
  const n = name.trim().toLowerCase();
  return FLAGS.get(n) ?? FLAGS.get(n.split(",").at(-1)!.trim()) ?? "";
};

/** Design library tones, ordered so neighbours on a route are easy to tell apart. */
export const STOP_TONES = ["teal", "orange", "blue", "pink", "amber", "purple", "green", "rose", "cyan", "indigo", "lime", "fuchsia"];
export const stopTone = (stop: Stop, index: number) => stop.tone ?? STOP_TONES[index % STOP_TONES.length];
/** The first tone no other stop in the list uses. */
export const freeTone = (stops: Stop[]) => {
  const used = new Set(stops.map(stopTone));
  return STOP_TONES.find((t) => !used.has(t)) ?? STOP_TONES[stops.length % STOP_TONES.length];
};
/** One tone per category, the same on every screen. */
const CATEGORY_TONES: Record<string, string> = {
  Accommodation: "indigo", Food: "orange", Transport: "blue", Activities: "pink", Shopping: "purple", Other: "yellow",
  "Travel between stops": "cyan",
};
export function categoryTone(name: string): string {
  if (CATEGORY_TONES[name]) return CATEGORY_TONES[name];
  const spare = ["emerald", "rose", "lime", "fuchsia", "amber", "teal"];
  return spare[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % spare.length];
}
export const CATEGORY_IDEAS = ["Accommodation", "Food", "Transport", "Activities", "Shopping"];

export const newStop = (s: Partial<Stop>): Stop => ({
  id: uid(), name: "", amount: 0, startDate: "", endDate: "", arrivalCost: 0,
  split: "categories", categories: [], children: [], ...s,
});
export const newTrip = (t: Partial<Trip>): Trip => ({
  id: uid(), name: "", description: "", startDate: "", endDate: "", budget: 0, currency: "EUR",
  stops: [], returnCost: 0, expenses: [], updatedAt: Date.now(), ...t,
});

export function duplicateTrip(trip: Trip): Trip {
  const copy = (s: Stop): Stop => ({
    ...s, id: uid(), categories: s.categories.map((c) => ({ ...c, id: uid() })), children: s.children.map(copy),
  });
  return newTrip({ ...trip, id: uid(), name: `${trip.name} (copy)`, stops: trip.stops.map(copy), expenses: [], updatedAt: Date.now() });
}

/** How far into the trip a day is, 0 to 100. */
export function daysGone(trip: { startDate: string; endDate: string }, now = today()): number {
  if (!trip.startDate || !trip.endDate || now < trip.startDate) return 0;
  const days = nights(trip.startDate, trip.endDate) + 1;
  return Math.min(100, Math.round(((nights(trip.startDate, now) + 1) / days) * 100));
}

export function exampleTrip(): Trip {
  const year = new Date().getFullYear() + 1;
  const cats = (...shares: [string, number][]) => shares.map(([name, share]) => ({ id: uid(), name, share }));
  return newTrip({
    name: "Example: two weeks in Japan",
    description: "Change anything here, or delete it when you're done.",
    startDate: `${year}-04-03`, endDate: `${year}-04-17`, budget: 3200, returnCost: 380,
    stops: [
      newStop({ name: "Tokyo", amount: 820, arrivalCost: 410, startDate: `${year}-04-03`, endDate: `${year}-04-08`,
        categories: cats(["Accommodation", 0.5], ["Food", 0.3], ["Activities", 0.2]) }),
      newStop({ name: "Kyoto", amount: 640, arrivalCost: 85, startDate: `${year}-04-08`, endDate: `${year}-04-12`,
        categories: cats(["Accommodation", 0.55], ["Food", 0.25], ["Transport", 0.2]) }),
      newStop({ name: "Osaka", amount: 480, arrivalCost: 10, startDate: `${year}-04-12`, endDate: `${year}-04-17` }),
    ],
  });
}
