import { StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/600.css";
import "./styles.css";
import { DevicesDialog } from "./dialogs";
import { StopPage } from "./StopPage";
import { dismiss, isCurrentKey, isKey, linkTo, start, useStore, type SyncState } from "./store";
import { TripPage } from "./TripPage";
import { TripsPage } from "./TripsPage";
import { Dialog, Icon } from "./ui";

const SYNC: Record<SyncState, string> = {
  idle: "",
  saving: "Saving",
  saved: "Saved",
  local: "Saved on this device only",
  full: "Too much to sync. Delete an old trip.",
};

const subscribe = (fn: () => void) => (addEventListener("hashchange", fn), () => removeEventListener("hashchange", fn));

function App() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const { doc, sync, toast } = useStore();
  const [devices, setDevices] = useState(false);
  const [view, id, ...path] = hash.replace(/^#\//, "").split("/");
  const trip = doc.trips.find((t) => t.id === id && !t.deleted);
  useEffect(() => { void scrollTo(0, 0); }, [hash]);
  useEffect(() => { document.title = trip ? `${trip.name} | Travel budget` : "Travel budget"; }, [trip]);

  const linking = view === "link" && isKey(id ?? "");
  const own = linking && isCurrentKey(id);
  const leaveLink = () => location.replace("#/");

  return (
    <>
      <div className="topbar">
        <a href="#/">Travel budget</a>
        <span role="status">{SYNC[sync]}</span>
        <button className="icon" aria-label="Your devices" title="Your devices" onClick={() => setDevices(true)}><Icon name="devices" /></button>
      </div>
      {trip && view === "spending" ? <TripPage trip={trip} tab="spending" />
        : trip && view === "trip" ? (path.length ? <StopPage trip={trip} path={path} /> : <TripPage trip={trip} tab="plan" />)
        : id && (view === "trip" || view === "spending") ? <main><p className="empty">This trip isn't on this device, or it was deleted. <a href="#/">See all trips</a></p></main>
        : <TripsPage />}
      {devices && <DevicesDialog onClose={() => setDevices(false)} />}
      {linking && (
        <Dialog title={own ? "Already linked" : "Link this device?"} onClose={leaveLink}>
          <p>{own
            ? "This device already shows the trips behind this link."
            : "This device will show the trips behind this link. Any trips already here are added to them, and everyone with the link can see them."}</p>
          <div className="actions">
            {!own && <button className="quiet" onClick={leaveLink}>Cancel</button>}
            <button className="primary" onClick={() => { if (!own) linkTo(id); leaveLink(); }}>{own ? "See trips" : "Link this device"}</button>
          </div>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status" key={toast.id}>
          <span>{toast.text}</span>
          {toast.undo && <button onClick={() => { toast.undo!(); dismiss(); }}>Undo</button>}
        </div>
      )}
    </>
  );
}

start();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
