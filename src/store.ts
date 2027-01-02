import { useSyncExternalStore } from "react";
import { isDoc, mergeDocs, slim, samePlan } from "../shared/merge";
import type { Doc, Trip } from "../shared/types";

const DOC = "travel.doc";
const KEY = "travel.key";
const DIRTY = "travel.dirty";
const ALPHABET = "abcdefghijklmnopqrstuvwxyz23456789";

export type SyncState = "idle" | "saving" | "saved" | "local" | "full";
interface State {
  doc: Doc;
  sync: SyncState;
}

function read(name: string): string | null {
  try { return localStorage.getItem(name); } catch { return null; }
}
function write(name: string, value: string) {
  try { localStorage.setItem(name, value); } catch { /* private mode: stays in memory */ }
}
function parse(text: string | null): Doc {
  try {
    const doc: unknown = JSON.parse(text ?? "");
    if (isDoc(doc)) return doc;
  } catch { /* first visit */ }
  // Never overwrite something unreadable without keeping a copy.
  if (text) write("travel.doc.unreadable", text);
  return { v: 1, trips: [] };
}
function newKey(): string {
  let key = "";
  while (key.length < 26)
    for (const byte of crypto.getRandomValues(new Uint8Array(32)))
      // Drop the top of the range so every character is equally likely.
      if (byte < 238 && key.length < 26) key += ALPHABET[byte % 34];
  return key;
}

let key = read(KEY) ?? newKey();
write(KEY, key);
let state: State = { doc: parse(read(DOC)), sync: "idle" };
let edits = 0;
let dirty = read(DIRTY) === "1";
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  if (patch.doc) write(DOC, JSON.stringify(patch.doc));
  listeners.forEach((l) => l());
}
export const useStore = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => state);

function setDirty(value: boolean) {
  dirty = value;
  write(DIRTY, value ? "1" : "0");
}

let timer: ReturnType<typeof setTimeout> | undefined;
let busy = false;
function schedule(ms = 2000) {
  clearTimeout(timer);
  timer = setTimeout(() => void sync(), ms);
}

async function sync() {
  if (busy) return schedule(1000);
  // Nothing worth storing yet.
  if (!state.doc.trips.length && !dirty && state.sync !== "idle") return;
  busy = true;
  const sending = dirty;
  const at = edits;
  const usedKey = key;
  const body = sending ? JSON.stringify(state.doc) : undefined;
  if (sending) set({ sync: "saving" });
  try {
    const res = await fetch("/api/sync", {
      method: sending ? "POST" : "GET",
      headers: { "x-trips-key": usedKey, ...(sending && { "Content-Type": "application/json" }) },
      body,
      // Lets a save finish when the app is closed right after an edit.
      keepalive: !!body && body.length < 60_000,
    });
    if (res.status === 413) return set({ sync: "full" });
    if (!res.ok) throw new Error(String(res.status));
    const remote: unknown = await res.json();
    if (!isDoc(remote)) throw new Error("bad response");
    if (usedKey !== key) return;
    if (sending && at === edits) setDirty(false);
    const doc = mergeDocs(state.doc, remote);
    const changed = JSON.stringify(doc) !== JSON.stringify(state.doc);
    // Undo would put back a version from before the other device's edit.
    if (changed) forgetUndo();
    set({ sync: dirty ? "saving" : "saved", ...(changed && { doc }) });
  } catch {
    set({ sync: "local" });
    if (dirty) schedule(30_000);
  } finally {
    busy = false;
    if (dirty && at !== edits) schedule();
  }
}

function change(doc: Doc) {
  // An undo restores the whole trip, so it must not outlive the next edit.
  forgetUndo();
  edits++;
  setDirty(true);
  set({ doc: slim(doc), sync: state.sync === "local" || state.sync === "full" ? state.sync : "saving" });
  schedule();
}

const byId = (id: string) => state.doc.trips.find((t) => t.id === id);

/** A time later than the last edit, even if this device's clock runs behind. */
export const stamp = (last = 0) => Math.max(Date.now(), last + 1);

export function saveTrip(trip: Trip) {
  const old = byId(trip.id);
  // The trip's stamp says when its plan changed. Expenses carry their own, so
  // logging one on a stale phone can't overwrite a newer plan from elsewhere.
  const saved = { ...trip, updatedAt: old && samePlan(old, trip) ? old.updatedAt : stamp(old?.updatedAt) };
  change({
    v: 1,
    trips: byId(trip.id) ? state.doc.trips.map((t) => (t.id === trip.id ? saved : t)) : [...state.doc.trips, saved],
  });
}

/** Edit a trip. With a message, a toast offers to put it back the way it was. */
export function editTrip(id: string, fn: (trip: Trip) => Trip, message?: string) {
  const before = byId(id);
  if (!before) return;
  saveTrip(fn(before));
  if (!message) return;
  notify(message, () => {
    const current = byId(id);
    const latest = new Map(current?.expenses.map((e) => [e.id, e.updatedAt]));
    // Restored expenses need a newer stamp to win over the change being undone,
    // and ones added since must survive the undo.
    const kept = new Set(before.expenses.map((e) => e.id));
    saveTrip({
      ...before,
      expenses: [
        ...before.expenses.map((e) => ({ ...e, updatedAt: stamp(latest.get(e.id) ?? e.updatedAt) })),
        ...(current?.expenses ?? []).filter((e) => !kept.has(e.id)),
      ],
    });
  });
}

let dropUndo: (() => void) | undefined;
function forgetUndo() {
  dropUndo?.();
  dropUndo = undefined;
}
export function notify(text: string, undo?: () => void) {
  const leave = window.LiquidGlass?.toast(text, undo ? { undo } : {});
  dropUndo = undo && leave;
}

export const deleteTrip = (trip: Trip) => editTrip(trip.id, (t) => ({ ...t, deleted: true }), `${trip.name} deleted`);

export const linkUrl = () => `${location.origin}/#/link/${key}`;
export const isKey = (k: string) => /^[a-z2-9]{26}$/.test(k);
export const isCurrentKey = (k: string) => k === key;
/** Use another device's trips, bringing along any already on this one. */
export function linkTo(other: string) {
  key = other;
  write(KEY, key);
  edits++;
  setDirty(state.doc.trips.length > 0);
  set({ sync: "idle" });
  void sync();
}

export function restore(text: string): boolean {
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { return false; }
  if (!isDoc(doc)) return false;
  change(mergeDocs(state.doc, doc));
  return true;
}

let lastPull = 0;
function pull() {
  if (document.visibilityState !== "visible") {
    if (dirty && !busy) void sync();
    return;
  }
  if (Date.now() - lastPull < 20_000) return;
  lastPull = Date.now();
  void sync();
}
export function start() {
  pull();
  document.addEventListener("visibilitychange", pull);
  addEventListener("online", () => void sync());
  // Keep two tabs on the same device in step.
  addEventListener("storage", (e) => {
    if (e.key === KEY && e.newValue) key = e.newValue;
    if (e.key === DOC) set({ doc: mergeDocs(state.doc, parse(e.newValue)) });
  });
}
