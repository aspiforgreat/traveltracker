import { barsIn, shiftStop, weeksOf } from "../src/calendar";
import { describe, expect, it } from "vitest";
import { isDoc, mergeDocs, samePlan } from "../shared/merge";
import type { Doc, Expense } from "../shared/types";
import * as m from "../src/model";
import { newStop } from "../src/model";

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

describe("typing and checking", () => {
  it("reads amounts the way people write them", () => {
    const cases: [string, number | null][] = [["1200", 1200], ["1,200", 1200], ["1.200", 1200], ["€1,200.50", 1200.5], ["1.200,50", 1200.5], ["12,5", 12.5], ["1,234,567", 1234567], ["", null], ["abc", null], ["-5", null]];
    for (const [text, n] of cases) expect(m.parseAmount(text), text).toBe(n);
  });
  it("lets a lone category or an empty budget be set", () => {
    const one = m.newStop({ amount: 100, categories: m.addCategory([], "Food") });
    expect(m.withCategoryAmount(one, 0, 50).amount).toBe(50);
    const two = m.newStop({ amount: 0, categories: m.addCategory(one.categories, "Fun") });
    expect(m.categoryAmounts(m.withCategoryAmount(two, 1, 80))).toEqual([0, 80]);
  });
  it("points out stops that don't fit", () => {
    const a = m.newStop({ name: "A", startDate: "2027-05-01", endDate: "2027-05-05" });
    const b = m.newStop({ name: "B", startDate: "2027-05-04", endDate: "2027-05-20", amount: 10, split: "stops", children: [m.newStop({ amount: 20 })] });
    expect(m.stopIssues(a, undefined, { startDate: "2027-05-01", endDate: "2027-05-10" })).toEqual([]);
    expect(m.stopIssues(b, a, { startDate: "2027-05-01", endDate: "2027-05-10" })).toHaveLength(3);
  });
  it("writes a spreadsheet that can't run formulas", () => {
    const csv = m.expensesCsv(m.newTrip({ expenses: [expense({ note: '=1+1, "x"', date: "2027-01-01", category: "Food" })] }));
    expect(csv.split("\r\n")[1]).toBe('2027-01-01,"\'=1+1, ""x""",Food,Whole trip,1,EUR,1,EUR');
  });
  it("keeps the deepest stops the app offers", () => {
    let stop = m.newStop({});
    for (let i = 0; i < m.MAX_LEVELS + 1; i++) stop = m.newStop({ split: "stops", children: [stop] });
    expect(isDoc(doc(m.newTrip({ stops: [stop] })))).toBe(true);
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
  it("keeps a newer plan when a stale device only added an expense", () => {
    const base = m.newTrip({ id: "t", name: "Old", updatedAt: 1 });
    const phone = { ...base, expenses: [expense({ id: "x" })] };
    expect(samePlan(base, phone)).toBe(true);
    const pc = { ...base, name: "New", updatedAt: 2 };
    expect(samePlan(base, pc)).toBe(false);
    for (const merged of [mergeDocs(doc(phone), doc(pc)), mergeDocs(doc(pc), doc(phone))]) {
      expect(merged.trips[0].name).toBe("New");
      expect(merged.trips[0].expenses).toHaveLength(1);
    }
  });
  it("does not bring deleted things back", () => {
    const trip = m.newTrip({ id: "t", updatedAt: 1, expenses: [expense({})] });
    const gone = { ...trip, updatedAt: 2, deleted: true, expenses: [expense({ updatedAt: 2, deleted: true })] };
    const merged = mergeDocs(doc(gone), doc(trip));
    expect(merged.trips[0].deleted).toBe(true);
    expect(merged.trips[0].expenses).toEqual([]);
  });
  it("forgets what was in deleted expenses but still deletes them elsewhere", () => {
    const trip = m.newTrip({ id: "t", updatedAt: 1, expenses: [expense({ note: "private" })] });
    const after = { ...trip, updatedAt: 2, expenses: [expense({ note: "private", updatedAt: 2, deleted: true })] };
    const [e] = mergeDocs(doc(after), doc(trip)).trips[0].expenses;
    expect([e.deleted, e.note, e.amount]).toEqual([true, "", 0]);
  });
  it("rejects malformed data", () => {
    expect(isDoc(doc(m.exampleTrip()))).toBe(true);
    expect(isDoc({ v: 1, trips: [{ id: "x" }] })).toBe(false);
    expect(isDoc(null)).toBe(false);
  });
});

describe("calendar", () => {
  const stop = (id: string, startDate: string, endDate: string) => newStop({ id, name: id, startDate, endDate });
  const route = [stop("a", "2027-03-01", "2027-03-05"), stop("b", "2027-03-05", "2027-03-09"), newStop({ id: "x", name: "x" })];
  const dates = (stops: ReturnType<typeof shiftStop>) => stops.map((s) => `${s.id} ${s.startDate.slice(8)}-${s.endDate.slice(8)}`);

  it("moves a stop and puts the route in date order, leaving undated stops alone", () => {
    expect(dates(shiftStop(route, "b", "move", -10))).toEqual(["b 23-27", "a 01-05", "x -"]);
  });
  it("takes the neighbour along when the shared day moves", () => {
    expect(dates(shiftStop(route, "a", "end", 2))).toEqual(["a 01-07", "b 07-09", "x -"]);
    expect(dates(shiftStop(route, "b", "start", -1))).toEqual(["a 01-04", "b 04-09", "x -"]);
  });
  it("never lets a stop end before it starts", () => {
    expect(dates(shiftStop(route, "a", "end", -20))[0]).toBe("a 01-01");
  });
  it("shares the day of a change between two bars", () => {
    const week = weeksOf("2027-03")[0];
    expect(barsIn(week, route).map((b) => b.lane)).toEqual([0, 0]);
  });
});

describe("travel from the plan", () => {
  it("counts each leg once as money spent, beside logged expenses", () => {
    const trip = m.newTrip({
      returnCost: 30,
      stops: [newStop({ name: "A", arrivalCost: 100 }), newStop({ name: "B", arrivalCost: 20, split: "stops", children: [newStop({ name: "C", arrivalCost: 5 })] })],
      expenses: [{ id: "e", amount: 10, note: "", date: "2027-01-01", stopId: "", category: "Food", updatedAt: 1 }],
    });
    expect(m.tripTravel(trip).map((t) => t.label)).toEqual(["Getting to A", "A to B", "Getting to C", "Getting home"]);
    expect(m.spentOn(trip)).toBe(165);
    expect(trip.expenses).toHaveLength(1);
  });
});

describe("a stop with smaller stops and categories", () => {
  const stop = newStop({
    amount: 600, children: [newStop({ amount: 150, arrivalCost: 50 })],
    categories: [{ id: "a", name: "Food", share: 0.25 }, { id: "b", name: "Other", share: 0.75 }],
  });
  it("splits only what the smaller stops leave, so nothing counts twice", () => {
    expect(m.categoryAmounts(stop)).toEqual([100, 300]);
    expect(m.sum([...m.plannedByCategory([stop]).values()])).toBe(600);
  });
  it("sets a category within what is left", () => {
    expect(m.categoryAmounts(m.withCategoryAmount(stop, 0, 200))).toEqual([200, 200]);
  });
});
