import { useEffect, useRef } from "react";

/** The faint world map behind every screen, which draws itself once on opening. */
export function MapBackground() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let gone = false;
    let stop = () => {};
    // Loaded after the app, so the map never delays the trips.
    Promise.all([import("lottie-web/build/player/lottie_light"), import("./map.json")]).then(([player, data]) => {
      if (gone) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const map = player.default.loadAnimation({
        container: ref.current!, renderer: "svg", loop: false, autoplay: !still,
        animationData: structuredClone(data.default),
      });
      if (still) map.goToAndStop(map.totalFrames - 1, true);
      stop = () => map.destroy();
    }).catch(() => { /* offline on a first visit: the app works without it */ });
    return () => { gone = true; stop(); };
  }, []);
  return <div className="map" aria-hidden="true" ref={ref} />;
}
