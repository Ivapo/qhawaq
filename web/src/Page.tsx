import { useMemo } from "react";

import { Footer } from "./Footer";
import { Whole } from "./icons";
import type { Live } from "./live";
import { MapView, type Painter } from "./MapView";

export function Page({ live }: { live: Live }) {
  const painters = useMemo(() => new Set<Painter>(), []);
  return (
    <>
      <main>
        <MapView live={live} painters={painters} />
        <div className="zoom glass" role="group" aria-label="Map">
          <button type="button" aria-label="Zoom in" onClick={() => live.zoom(1)}>
            +
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => live.zoom(-1)}>
            −
          </button>
          <button
            type="button"
            aria-label="Show the whole world"
            title="Whole world"
            onClick={() => live.wholeWorld()}
          >
            <Whole />
          </button>
        </div>
      </main>
      <Footer live={live} />
    </>
  );
}
