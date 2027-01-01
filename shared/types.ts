export interface Category {
  id: string;
  name: string;
  /** Fraction of the stop's amount, 0 to 1. Shares in a stop add up to 1. */
  share: number;
}

export interface Stop {
  id: string;
  name: string;
  amount: number;
  startDate: string;
  endDate: string;
  /** Cost of getting to this stop from the one before it. */
  arrivalCost: number;
  split: "categories" | "stops";
  categories: Category[];
  children: Stop[];
  /** Category color from the design library. Stays with the stop when it moves. */
  tone?: string;
}

export interface Expense {
  id: string;
  /** In the currency of the trip. */
  amount: number;
  /** What was really paid, when that was in another currency. */
  paid?: { amount: number; currency: string; rate: number };
  note: string;
  date: string;
  /** Top-level stop, or "" when not tied to one. */
  stopId: string;
  category: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface Trip {
  id: string;
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  budget: number;
  currency: string;
  stops: Stop[];
  returnCost: number;
  expenses: Expense[];
  updatedAt: number;
  deleted?: boolean;
}

export interface Doc {
  v: 1;
  trips: Trip[];
}
