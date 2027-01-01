import { useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { Card } from "./Card";
import { Footer } from "./Footer";
import { Whole } from "./icons";
import { type Live, useLive } from "./live";
import { MapView, type Painter } from "./MapView";
import { Panels } from "./Panels";
import { sphere } from "./sphere";
import { Time } from "./Time";

export function Page({ live }: { live: Live }) {
  const painters = useMemo(() => new Set<Painter>(), []);
  const main = useRef<HTMLElement>(null);
  const panel = useLive(live, (l) => l.panel !== null);

  useLayoutEffect(() => {
    const box = (name: string) => main.current!.querySelector<HTMLElement>(name)!.getBoundingClientRect();
    live.middle = () => {
      const time = box(".time");
      const { w } = live.size;
      // On a phone the card is over the map, else beside it, and a panel takes its place.
      const above = box(".card").width > w / 2;
      const card = box(above && live.panel ? ".panel" : ".card");
      return { x: above ? w / 2 : (card.right + w) / 2, y: ((above ? card.bottom : 0) + time.top) / 2 };
    };
  }, [live]);

  return (
    <>
      <main ref={main} className={panel ? "opened-panel" : undefined}>
        <MapView live={live} painters={painters} />
        <Card live={live} />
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
        <Panels live={live} />
        <Sphere live={live} painters={painters} />
        <Time live={live} painters={painters} />
      </main>
      <Footer live={live} />
    </>
  );
}

/** A picture and not a control: nobody is told of it who cannot see it, and a click on it does nothing. */
function Sphere({ live, painters }: { live: Live; painters: Set<Painter> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const paint = sphere(canvas.current!, live);
    painters.add(paint);
    return () => {
      painters.delete(paint);
    };
  }, [live, painters]);
  return (
    <div className="sphere glass" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
