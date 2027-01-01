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

/**
 * Combine two copies of the data. Trips resolve as a whole, but expenses merge
 * one by one, so logging costs on a phone never loses plan edits from a PC.
 */
export function mergeDocs(a: Doc, b: Doc): Doc {
  return {
    v: 1,
    trips: mergeById<Trip>(a.trips, b.trips, (older, newer) => ({
      ...newer,
      expenses: mergeById<Expense>(older.expenses, newer.expenses),
    })),
  };
}

const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
const str = (x: unknown) => typeof x === "string" && x.length <= 2000;
const obj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

function isStop(x: unknown, depth = 0): boolean {
  return (
    depth < 8 &&
    obj(x) &&
    [x.id, x.name, x.startDate, x.endDate].every(str) &&
    num(x.amount) &&
    num(x.arrivalCost) &&
    (x.split === "categories" || x.split === "stops") &&
    Array.isArray(x.categories) &&
    x.categories.every((c) => obj(c) && str(c.id) && str(c.name) && num(c.share)) &&
    Array.isArray(x.children) &&
    x.children.every((c) => isStop(c, depth + 1))
  );
}

const isExpense = (x: unknown) =>
  obj(x) && [x.id, x.note, x.date, x.stopId, x.category].every(str) && num(x.amount) && num(x.updatedAt);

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
