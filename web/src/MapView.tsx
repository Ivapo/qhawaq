// The map in the window: its canvas, the names that lie over it as text, and the frame loop that
// moves the whole page.

import { useEffect, useRef } from "react";

import { listen } from "./gestures";
import type { Live } from "./live";
import { WorldMap } from "./map";
import { type City, fromCity, fromPoint } from "./places";
import { across, down, under } from "./projection";
import { THEMES } from "./theme";

/** Each is called at every frame, after the map is drawn, with the time of the frame in ms. */
export type Painter = (at: number) => void;

export function MapView({ live, painters }: { live: Live; painters: Set<Painter> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const placeName = useRef<HTMLSpanElement>(null);
  const satelliteName = useRef<HTMLSpanElement>(null);
  const pointedName = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = canvas.current!;
    const { orbits, world, satellites, constants } = live;
    const limit = constants.daylight_limit.value;
    const map = new WorldMap(element, orbits.engine, world, satellites.length, limit);

    const measure = () => live.resize({ w: element.clientWidth, h: element.clientHeight });
    measure();
    const size = new ResizeObserver(measure);
    size.observe(element);

    const stop = listen(element, {
      pan: (dx, dy) => live.pan(dx, dy),
      zoomAt: (factor, x, y) => live.zoomAt(factor, x, y),
      point: (at) => live.point(at),
      click(x, y) {
        const satellite = map.satelliteAt(x, y);
        // Not by the browser: some give the focus to no canvas. A panel gives it back to here.
        element.focus({ preventScroll: true });
        if (satellite !== null) return live.followSatellite(satellite);
        const city = map.cityAt(live, x, y);
        if (city) return live.choose(fromCity(city), false);
        const at = under(live.size, live.view, x, y);
        if (at) live.choose(fromPoint(...(at.map((v) => Math.round(v * 100) / 100) as typeof at)), false);
      },
    });

    // The city under the pointer is looked for again only when the pointer or the map has moved.
    let cityKey = "";
    let city: City | null = null;

    function names() {
      const { size, view, theme, place, followed, pointer, cityNames } = live;
      const colours = THEMES[theme];
      const of = (night: boolean) => (night ? colours.byNight : colours.byDay);

      const spot = followed === null ? null : map.spot(followed);
      const x = place ? across(size, view, place.longitude) : 0;
      put(satelliteName.current!, spot && followed !== null ? satellites[followed] : null, {
        x: spot?.x ?? 0,
        y: (spot?.y ?? 0) - 15,
        // Each name is on the far side of the other's mark.
        left: !place || !spot || spot.x < x,
        gap: 12,
        ...of(spot?.night ?? false),
      });
      put(placeName.current!, place && place.name, {
        x,
        y: place ? down(size, view, place.latitude) : 0,
        // Off the line between the two, also where the name is long.
        left: spot !== null && spot.x > x && spot.x - x < 320,
        gap: 12,
        ...of(map.placeIsDark()),
      });

      const over = pointer && map.satelliteAt(pointer.x, pointer.y);
      const key = [pointer?.x, pointer?.y, view.lon, view.y, view.k].join();
      if (key !== cityKey) {
        cityKey = key;
        city = pointer && map.cityAt(live, pointer.x, pointer.y);
      }
      const element = pointedName.current!;
      canvas.current!.style.cursor = over !== null ? "pointer" : "crosshair";
      if (over !== null && over !== followed) {
        const at = map.spot(over)!;
        put(element, satellites[over], { x: at.x, y: at.y - 15, left: false, gap: 12, ...of(at.night) });
      } else if (over === null && city && !cityNames && city[0] !== place?.name) {
        const cx = across(size, view, city[2]);
        const cy = down(size, view, city[3]);
        put(element, city[0], { x: cx, y: cy, left: false, gap: 9, ...of(map.cityIsDark(city)) });
      } else put(element, null);
    }

    let next = requestAnimationFrame(function frame(at) {
      live.frame(at);
      map.draw({
        time: live.clock.time,
        view: live.view,
        size: live.size,
        ratio: devicePixelRatio,
        theme: THEMES[live.theme],
        names: live.cityNames,
        place: live.place,
        lit: live.lit,
        followed: live.followed,
        reach: live.reach(),
      });
      names();
      for (const paint of painters) paint(at);
      next = requestAnimationFrame(frame);
    });
    return () => {
      cancelAnimationFrame(next);
      size.disconnect();
      stop();
    };
  }, [live, painters]);

  return (
    <>
      <canvas
        className="map"
        ref={canvas}
        tabIndex={-1}
        role="img"
        aria-label="World map with radar satellites. Click to choose a place, or a satellite."
      />
      <div aria-hidden="true">
        <span className="map-name" ref={placeName} />
        <span className="map-name" ref={satelliteName} />
        <span className="map-name city" ref={pointedName} />
      </div>
    </>
  );
}

interface Spot {
  x: number;
  y: number;
  left: boolean;
  gap: number;
  name: string;
  halo: string;
}

/** Puts a name beside a point of the map, or takes it away. */
function put(element: HTMLElement, text: string | null, at?: Spot) {
  if (text === null || !at) {
    if (element.textContent) element.textContent = "";
    return;
  }
  if (element.textContent !== text) element.textContent = text;
  const x = at.left ? `calc(${(at.x - at.gap).toFixed(1)}px - 100%)` : `${(at.x + at.gap).toFixed(1)}px`;
  element.style.transform = `translate(${x}, calc(${at.y.toFixed(1)}px - 50%))`;
  element.style.color = at.name;
  element.style.setProperty("--halo", at.halo);
}
