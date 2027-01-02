import { Component, StrictMode, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import type { Trip } from "../shared/types";
import "./styles.css";
import { SettingsDialog, TripDialog } from "./dialogs";
import { MapBackground } from "./MapBackground";
import { formatRange } from "./model";
import { StopPage } from "./StopPage";
import { isCurrentKey, isKey, linkTo, start, useStore, type SyncState } from "./store";
import { TripPage } from "./TripPage";
import { TripsPage } from "./TripsPage";
import { download, Icon, SaveFoot, Sheet, useGlassEvent, type IconName } from "./ui";

const SYNC: Record<SyncState, string> = {
  idle: "",
  saving: "Saving",
  saved: "Saved",
  local: "On this device only",
  full: "Too much to sync. Delete an old trip.",
};

const subscribe = (fn: () => void) => (addEventListener("hashchange", fn), () => removeEventListener("hashchange", fn));
const LAST = "travel.last";

function Find({ trips, trip, run }: { trips: Trip[]; trip?: Trip; run: (command: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useGlassEvent<string>(ref, "choose", (e) => {
    if (e.detail.startsWith("#")) location.hash = e.detail;
    else setTimeout(() => run(e.detail), 250); // after this sheet has left
  });
  const option = (value: string, icon: IconName, name: string, hint: string, words = "") => (
    <li key={value} role="option" aria-selected="false" data-value={value} data-words={words}><Icon name={icon} /> {name}<span className="lg-hint">{hint}</span></li>
  );
  return (
    <dialog className="lg-spotlight lg-glass" id="find" data-key="k" aria-label="Search" ref={ref}>
      <label>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
        <input role="combobox" aria-expanded="true" aria-controls="found" placeholder="Find a trip, a stop or an action" aria-label="Search" />
      </label>
      <ul role="listbox" id="found" aria-label="Results">
        {trip && option("expense", "spending", "Add an expense", trip.name, "spend pay cost")}
        {option("trip", "plus", "New trip", "Action", "add create")}
        {option("settings", "settings", "Settings", "Devices, look, backup", "theme dark light accent sound link qr phone")}
        {trips.flatMap((t) => [
          option(`#/trip/${t.id}`, "plan", t.name, t.startDate ? formatRange(t.startDate, t.endDate, true) : "Plan", "plan trip"),
          option(`#/spending/${t.id}`, "spending", `Spending in ${t.name}`, "Spending", "expenses"),
          ...t.stops.map((s) => option(`#/trip/${t.id}/${s.id}`, "split", s.name, t.name, "stop")),
        ])}
      </ul>
      <p className="lg-none">Nothing found</p>
    </dialog>
  );
}

function LinkSheet({ id }: { id: string }) {
  // Decided once, so the words don't change while the sheet is leaving.
  const [own] = useState(() => isCurrentKey(id));
  return (
    <Sheet small title={own ? "Already linked" : "Link this device?"} onClose={() => location.replace("#/")} onSubmit={() => { if (!own) linkTo(id); }}
      foot={own ? <button className="lg-button is-primary">See trips</button> : <SaveFoot save="Link this device" />}>
      <p>{own
        ? "This device already shows the trips behind this link."
        : "This device will show the trips behind this link. Any trips already here are added to them, and everyone with the link can see them."}</p>
    </Sheet>
  );
}

const phone = matchMedia("(max-width: 640px)");
const onPhone = (fn: () => void) => (phone.addEventListener("change", fn), () => phone.removeEventListener("change", fn));

function App() {
  // On a phone the header is part of the page. Glass floating there gets a second blur from iOS.
  const small = useSyncExternalStore(onPhone, () => phone.matches);
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const { doc, sync } = useStore();
  const [settings, setSettings] = useState(false);
  const [newTrip, setNewTrip] = useState(false);
  const [adding, setAdding] = useState(false);
  const [view, id, ...path] = hash.replace(/^#\//, "").split("/");
  const trips = doc.trips.filter((t) => !t.deleted);
  const trip = trips.find((t) => t.id === id);

  // Plan and Spending stay one tap away on every screen, for the trip opened last.
  const [last, setLast] = useState(() => { try { return localStorage.getItem(LAST); } catch { return null; } });
  useEffect(() => {
    if (!trip) return;
    setLast(trip.id);
    try { localStorage.setItem(LAST, trip.id); } catch { /* only a convenience */ }
  }, [trip?.id]);
  const focus = trip ?? trips.find((t) => t.id === last) ?? trips[0];

  useEffect(() => { void scrollTo(0, 0); }, [hash]);
  useEffect(() => { document.title = trip ? `${trip.name} | Travel budget` : "Travel budget"; }, [trip?.name]);

  const linking = view === "link" && isKey(id ?? "");
  const place = trip && (view === "trip" || view === "spending") ? view : "trips";
  const places: { key: string; name: string; icon: IconName; href: string }[] = [
    { key: "trips", name: "Trips", icon: "trips", href: "#/" },
    ...(focus ? [
      { key: "trip", name: "Plan", icon: "plan" as const, href: `#/trip/${focus.id}` },
      { key: "spending", name: "Spending", icon: "spending" as const, href: `#/spending/${focus.id}` },
    ] : []),
  ];
  const addExpense = () => {
    if (!focus) return;
    location.hash = `#/spending/${focus.id}`;
    setAdding(true);
  };
  const run = (command: string) => (command === "expense" ? addExpense() : command === "trip" ? setNewTrip(true) : setSettings(true));
  const status = <span className="sync lg-hint" role="status">{SYNC[sync]}</span>;

  return (
    <>
      <div className="backdrop lg-ambient" aria-hidden="true" />
      <MapBackground />
      <div className="topfade" aria-hidden="true" />
      <header className={small ? "topbar" : "topbar lg-bar lg-float at-top"}>
        <a className="lg-name" href="#/">Travel budget</a>
        {focus && <div className="lg-segmented on-computer" role="group" aria-label="Main">
          {places.map((p) => (
            <button key={p.key} type="button" aria-pressed={p.key === place} onClick={() => { location.hash = p.href; }}><Icon name={p.icon} /> {p.name}</button>
          ))}
        </div>}
        <span className="lg-spacer" />
        {status}
        <button type="button" className="lg-tool" aria-label="Search" data-open="#find"><Icon name="search" /></button>
        <button type="button" className="lg-tool" aria-label="Settings" onClick={() => setSettings(true)}><Icon name="settings" /></button>
      </header>

      {trip && view === "spending" ? <TripPage key={`s${trip.id}`} trip={trip} tab="spending" adding={adding} onAdding={setAdding} />
        : trip && view === "trip" ? (path.length ? <StopPage key={hash} trip={trip} path={path} /> : <TripPage key={trip.id} trip={trip} tab="plan" adding={false} onAdding={setAdding} />)
        : id && (view === "trip" || view === "spending") ? <main><p className="lead">This trip isn't on this device, or it was deleted. <a href="#/">See all trips</a></p></main>
        : <TripsPage onNew={() => setNewTrip(true)} />}

      {focus && (
        <div className="lg-tabset lg-float at-bottom on-phone">
          <nav className="lg-tabbar lg-glass" aria-label="Main">
            {places.map((p) => <a key={p.key} href={p.href} aria-current={p.key === place ? "page" : undefined}><Icon name={p.icon} />{p.name}</a>)}
          </nav>
          <button type="button" className="lg-orb is-primary lg-touch" aria-label={`Add an expense to ${focus.name}`} onClick={addExpense}><Icon name="plus" /></button>
        </div>
      )}

      <Find trips={trips} trip={focus} run={run} />
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
      {newTrip && <TripDialog onClose={() => setNewTrip(false)} />}
      {linking && <LinkSheet key={id} id={id} />}
    </>
  );
}

/** If a screen breaks, the trips are still there: say so and offer them. */
class Safety extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main>
        <h1>This screen stopped working</h1>
        <p className="lead">Your trips are still saved. Go back to the start, or download a copy of them first.</p>
        <div className="lg-row">
          <button type="button" className="lg-button is-primary" onClick={() => { location.hash = "#/"; location.reload(); }}>Back to your trips</button>
          <button type="button" className="lg-button" onClick={() => download("travel-budget-rescue.json", localStorage.getItem("travel.doc") ?? "", "application/json")}>Download backup</button>
        </div>
      </main>
    );
  }
}

start();
createRoot(document.getElementById("root")!).render(<StrictMode><Safety><App /></Safety></StrictMode>);
if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
