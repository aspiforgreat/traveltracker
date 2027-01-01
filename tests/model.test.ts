import { describe, expect, it } from "vitest";
import { isDoc, mergeDocs } from "../shared/merge";
import type { Doc, Expense } from "../shared/types";
import * as m from "../src/model";

const doc = (...trips: Doc["trips"]): Doc => ({ v: 1, trips });
const expense = (e: Partial<Expense>): Expense => ({
  id: "e", amount: 1, note: "", date: "", stopId: "", category: "", updatedAt: 1, ...e,
});

describe("budget maths", () => {
  it("splits without losing a unit to rounding", () => {
    expect(m.distribute(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(m.sum(m.distribute(1999, [3, 7, 11, 0.5]))).toBe(1999);
    expect(m.distribute(10, [0, 0])).toEqual([5, 5]);
  });
  it("fits stops to the goal after travel", () => {
    const stops = [m.newStop({ amount: 300 }), m.newStop({ amount: 100 })];
    expect(m.fitToGoal(stops, 1000, 200)!.map((s) => s.amount)).toEqual([600, 200]);
    expect(m.fitToGoal(stops, 100, 200)).toBeNull();
  });
  it("keeps category shares adding up to the whole", () => {
    let categories = m.addCategory(m.addCategory(m.addCategory([], "A"), "B"), "C");
    const stop = m.newStop({ amount: 900, categories });
    categories = m.setCategoryAmount(stop, 0, 600);
    expect(m.categoryAmounts({ ...stop, categories })).toEqual([600, 150, 150]);
    expect(m.sum(m.removeCategory(categories, categories[0].id).map((c) => c.share))).toBeCloseTo(1);
  });
  it("counts nested money once", () => {
    const stop = m.newStop({
      amount: 500, arrivalCost: 50, split: "stops",
      children: [
        m.newStop({ amount: 200, categories: [{ id: "f", name: "Food", share: 1 }] }),
        m.newStop({ amount: 100, arrivalCost: 20 }),
      ],
    });
    const planned = m.plannedByCategory([stop], 30);
    expect(planned.get("Food")).toBe(200);
    expect(planned.get(m.TRAVEL)).toBe(100);
    expect(planned.get(m.UNSORTED)).toBe(280);
    expect(m.sum([...planned.values()])).toBe(580);
  });
  it("places a new stop by date", () => {
    const a = m.newStop({ name: "a", startDate: "2027-01-01" });
    const c = m.newStop({ name: "c", startDate: "2027-01-09" });
    expect(m.insertStop([a, c], m.newStop({ name: "b", startDate: "2027-01-05" })).map((s) => s.name)).toEqual(["a", "b", "c"]);
  });
  it("finds flags and counts nights", () => {
    expect(m.flag("Kyoto, Japan")).toBe("🇯🇵");
    expect(m.flag("Somewhere")).toBe("");
    expect(m.nights("2027-03-27", "2027-03-30")).toBe(3);
  });
});

describe("merging devices", () => {
  it("keeps expenses from one device and plan edits from the other", () => {
    const base = m.newTrip({ id: "t", name: "Old", updatedAt: 1 });
    const phone = { ...base, updatedAt: 2, expenses: [expense({ id: "x" })] };
    const pc = { ...base, name: "New", updatedAt: 3, expenses: [expense({ id: "y" })] };
    for (const merged of [mergeDocs(doc(phone), doc(pc)), mergeDocs(doc(pc), doc(phone))]) {
      expect(merged.trips[0].name).toBe("New");
      expect(merged.trips[0].expenses.map((e) => e.id).sort()).toEqual(["x", "y"]);
    }
  });
  it("does not bring deleted things back", () => {
    const trip = m.newTrip({ id: "t", updatedAt: 1, expenses: [expense({})] });
    const gone = { ...trip, updatedAt: 2, deleted: true, expenses: [expense({ updatedAt: 2, deleted: true })] };
    const merged = mergeDocs(doc(gone), doc(trip));
    expect(merged.trips[0].deleted).toBe(true);
    expect(merged.trips[0].expenses[0].deleted).toBe(true);
  });
  it("rejects malformed data", () => {
    expect(isDoc(doc(m.exampleTrip()))).toBe(true);
    expect(isDoc({ v: 1, trips: [{ id: "x" }] })).toBe(false);
    expect(isDoc(null)).toBe(false);
  });
});
