import type { Doc, Expense, Trip } from "./types.js";

/** Union by id; the most recently edited copy of each item wins. */
function mergeById<T extends { id: string; updatedAt: number }>(
  a: T[],
  b: T[],
  combine: (older: T, newer: T) => T = (_older, newer) => newer,
): T[] {
  const out = new Map(a.map((item) => [item.id, item]));
  for (const item of b) {
    const other = out.get(item.id);
    if (!other) out.set(item.id, item);
    else if (item.updatedAt > other.updatedAt) out.set(item.id, combine(other, item));
    else out.set(item.id, combine(item, other));
  }
  return [...out.values()];
}

/** Whether two copies of a trip differ in nothing but their expenses. */
export function samePlan(a: Trip, b: Trip) {
  const plan = ({ expenses: _, updatedAt: __, ...rest }: Trip) => JSON.stringify(rest);
  return plan(a) === plan(b);
}

/** Deleted things keep only what other devices need to delete them too. */
export const slim = (doc: Doc): Doc => ({
  v: 1,
  trips: doc.trips.map((t) =>
    t.deleted
      ? { ...t, name: "", description: "", stops: [], expenses: [] }
      : t.expenses.some((e) => e.deleted && (e.note || e.amount || e.paid))
        ? { ...t, expenses: t.expenses.map((e) => (e.deleted ? { ...e, note: "", amount: 0, paid: undefined } : e)) }
        : t,
  ),
});

/**
 * Combine two copies of the data. Trips resolve as a whole, but expenses merge
 * one by one, so logging costs on a phone never loses plan edits from a PC.
 */
export function mergeDocs(a: Doc, b: Doc): Doc {
  return slim({
    v: 1,
    trips: mergeById<Trip>(a.trips, b.trips, (older, newer) =>
      newer.deleted ? newer : { ...newer, expenses: mergeById<Expense>(older.expenses, newer.expenses) },
    ),
  });
}

const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
const str = (x: unknown) => typeof x === "string" && x.length <= 2000;
const obj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** Levels of stops inside stops. The app stops offering more well before this. */
const MAX_DEPTH = 12;

function isStop(x: unknown, depth = 0): boolean {
  return (
    depth < MAX_DEPTH &&
    obj(x) &&
    [x.id, x.name, x.startDate, x.endDate].every(str) &&
    num(x.amount) &&
    num(x.arrivalCost) &&
    (x.tone === undefined || str(x.tone)) &&
    (x.split === "categories" || x.split === "stops") &&
    Array.isArray(x.categories) &&
    x.categories.every((c) => obj(c) && str(c.id) && str(c.name) && num(c.share)) &&
    Array.isArray(x.children) &&
    x.children.every((c) => isStop(c, depth + 1))
  );
}

const isExpense = (x: unknown) =>
  obj(x) && [x.id, x.note, x.date, x.stopId, x.category].every(str) && num(x.amount) && num(x.updatedAt) &&
  (x.paid === undefined || (obj(x.paid) && num(x.paid.amount) && num(x.paid.rate) && str(x.paid.currency)));

const isTrip = (x: unknown) =>
  obj(x) &&
  [x.id, x.name, x.description, x.startDate, x.endDate].every(str) &&
  typeof x.currency === "string" &&
  /^[A-Z]{3}$/.test(x.currency) &&
  num(x.budget) &&
  num(x.returnCost) &&
  num(x.updatedAt) &&
  Array.isArray(x.stops) &&
  x.stops.every((s) => isStop(s)) &&
  Array.isArray(x.expenses) &&
  x.expenses.every(isExpense);

export function isDoc(x: unknown): x is Doc {
  return obj(x) && x.v === 1 && Array.isArray(x.trips) && x.trips.every(isTrip);
}
