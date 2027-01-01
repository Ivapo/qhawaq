import { useLayoutEffect, useMemo, useRef } from "react";

import { Card } from "./Card";
import { Footer } from "./Footer";
import { Whole } from "./icons";
import type { Live } from "./live";
import { MapView, type Painter } from "./MapView";
import { Time } from "./Time";

export function Page({ live }: { live: Live }) {
  const painters = useMemo(() => new Set<Painter>(), []);
  const main = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const box = (name: string) => main.current!.querySelector<HTMLElement>(name)!.getBoundingClientRect();
    live.middle = () => {
      const [card, time] = [box(".card"), box(".time")];
      const { w } = live.size;
      // On a phone the card is over the map, else beside it.
      const above = card.width > w / 2;
      return { x: above ? w / 2 : (card.right + w) / 2, y: ((above ? card.bottom : 0) + time.top) / 2 };
    };
  }, [live]);

  return (
    <>
      <main ref={main}>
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
        <Time live={live} painters={painters} />
      </main>
      <Footer live={live} />
    </>
  );
}
