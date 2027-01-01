// The small sphere: the Earth as it is under the middle of the map, seen from straight above. A
// picture of what the map already knows. Its night, too, is asked from the engine, point by point.

import type { Live } from "./live";
import { latitudeAt } from "./projection";
import { depth, marks, rgb, THEMES } from "./theme";

const RAD = Math.PI / 180;
const TAU = 2 * Math.PI;

/** Across, in pixels of the page, and the sphere's radius in it. */
const SIDE = 106;
const RADIUS = SIDE / 2 - 3;
const MIDDLE = SIDE / 2;

/** Drawn this often, in ms: at 60 pictures a second, every twelfth at the latest. */
const EVERY = 180;

/** How deep its night is. Less than the map's, which has the coasts again on top. */
const NIGHT = 0.62;

/** The land, flat, at half a degree: about a pixel in the middle of the sphere. */
const FLAT = { columns: 720, rows: 360 };

type Vector = [number, number, number];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const toward = (latitude: number, longitude: number): Vector => {
  const c = Math.cos(latitude * RAD);
  return [c * Math.cos(longitude * RAD), c * Math.sin(longitude * RAD), Math.sin(latitude * RAD)];
};

/** Which way is right, up and out of the picture. */
interface Axes {
  right: Vector;
  up: Vector;
  out: Vector;
}

function axesAt(latitude: number, longitude: number): Axes {
  return {
    right: [-Math.sin(longitude * RAD), Math.cos(longitude * RAD), 0],
    up: toward(latitude + 90, longitude),
    out: toward(latitude, longitude),
  };
}

/** Latitude and longitude under the middle of each pixel of a square picture. A pixel outside the
 * sphere gets those of the rim beside it, so that the edge has the right colour. */
function placesUnder({ right, up, out }: Axes, side: number): Float64Array {
  const places = new Float64Array(2 * side * side);
  const scale = SIDE / side;
  for (let j = 0, i = 0; j < side; j++) {
    for (let k = 0; k < side; k++, i += 2) {
      let x = ((k + 0.5) * scale - MIDDLE) / RADIUS;
      let y = (MIDDLE - (j + 0.5) * scale) / RADIUS;
      const far = Math.hypot(x, y);
      if (far > 1) [x, y] = [x / far, y / far];
      const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
      const [a, b, c] = [0, 1, 2].map((n) => x * right[n] + y * up[n] + z * out[n]);
      places[i] = Math.asin(Math.max(-1, Math.min(1, c))) / RAD;
      places[i + 1] = Math.atan2(b, a) / RAD;
    }
  }
  return places;
}

/** How much of each half degree is land, from 0 to 255. */
function flatLand({ world }: Live): Uint8ClampedArray {
  const { columns, rows } = FLAT;
  const canvas = document.createElement("canvas");
  canvas.width = columns;
  canvas.height = rows;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.setTransform(columns / 360, 0, 0, -rows / 180, columns / 2, rows / 2);
  g.beginPath();
  for (const line of world.land) {
    for (const [i, [lon, lat]] of line.entries()) i ? g.lineTo(lon, lat) : g.moveTo(lon, lat);
    g.closePath();
  }
  g.fill("evenodd");
  return g.getImageData(0, 0, columns, rows).data.filter((_, i) => i % 4 === 3);
}

export function sphere(canvas: HTMLCanvasElement, live: Live): (at: number) => void {
  const flat = flatLand(live);
  const ground = document.createElement("canvas").getContext("2d")!;
  const dusk = document.createElement("canvas").getContext("2d")!;
  dusk.canvas.width = dusk.canvas.height = SIDE;
  const night = dusk.createImageData(SIDE, SIDE);
  const limit = live.constants.daylight_limit.value;

  let last = Number.NEGATIVE_INFINITY;
  let centre = "";
  let groundKey = "";
  let axes = axesAt(0, 0);
  let places: Float64Array = new Float64Array();

  function paintGround(side: number, sea: string, land: string) {
    ground.canvas.width = ground.canvas.height = side;
    const image = ground.createImageData(side, side);
    const under = side === SIDE ? places : placesUnder(axes, side);
    const [a, b] = [rgb(sea), rgb(land)];
    const { columns, rows } = FLAT;
    for (let i = 0; i < side * side; i++) {
      // Between the middles of four half degrees.
      const x = ((under[2 * i + 1] + 180) / 360) * columns - 0.5;
      const y = ((90 - under[2 * i]) / 180) * rows - 0.5;
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      const [fx, fy] = [x - x0, y - y0];
      const at = (dx: number, dy: number) => {
        const row = Math.max(0, Math.min(rows - 1, y0 + dy));
        return flat[row * columns + ((x0 + dx + columns) % columns)];
      };
      const top = at(0, 0) * (1 - fx) + at(1, 0) * fx;
      const bottom = at(0, 1) * (1 - fx) + at(1, 1) * fx;
      const part = (top * (1 - fy) + bottom * fy) / 255;
      for (let c = 0; c < 3; c++) image.data[4 * i + c] = a[c] + (b[c] - a[c]) * part;
      image.data[4 * i + 3] = 255;
    }
    ground.putImageData(image, 0, 0);
  }

  return (at) => {
    if (at - last < EVERY || !canvas.clientWidth) return;
    last = at;
    const { view, clock, place, followed, orbits } = live;
    const theme = THEMES[live.theme];
    const ratio = devicePixelRatio;
    const side = Math.round(SIDE * ratio);
    const middle = [Math.max(-90, Math.min(90, latitudeAt(view.y))), view.lon] as const;
    if (centre !== middle.join()) {
      centre = middle.join();
      axes = axesAt(...middle);
      places = placesUnder(axes, SIDE);
    }
    const key = [centre, side, theme.sea].join();
    if (key !== groundKey) {
      groundKey = key;
      paintGround(side, theme.sea, theme.land);
    }

    const heights = orbits.engine.sun_elevations_at(clock.time, places);
    const [r, gr, b] = rgb(theme.night);
    for (let i = 0; i < SIDE * SIDE; i++) {
      night.data[4 * i] = r;
      night.data[4 * i + 1] = gr;
      night.data[4 * i + 2] = b;
      night.data[4 * i + 3] = 255 * NIGHT * depth(heights[i], limit);
    }
    dusk.putImageData(night, 0, 0);

    if (canvas.width !== side) canvas.width = canvas.height = side;
    const g = canvas.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, side, side);
    g.save();
    g.scale(side / SIDE, side / SIDE);
    g.beginPath();
    g.arc(MIDDLE, MIDDLE, RADIUS, 0, TAU);
    g.clip();
    g.drawImage(ground.canvas, 0, 0, SIDE, SIDE);
    g.drawImage(dusk.canvas, 0, 0);
    g.restore();
    g.setTransform(side / SIDE, 0, 0, side / SIDE, 0, 0);
    g.beginPath();
    g.arc(MIDDLE, MIDDLE, RADIUS, 0, TAU);
    g.strokeStyle = theme.coast;
    g.lineWidth = 0.8;
    g.stroke();

    const now = orbits.engine.ground_points(clock.time);
    const spots = new Float64Array(2 * (live.satellites.length + 1));
    for (let i = 0; i < live.satellites.length; i++) {
      spots[2 * i] = now[3 * i] || 0;
      spots[2 * i + 1] = now[3 * i + 1] || 0;
    }
    spots.set(place ? [place.latitude, place.longitude] : [0, 0], 2 * live.satellites.length);
    const suns = orbits.engine.sun_elevations_at(clock.time, spots);
    const dotAt = (i: number, radius: number, colour: string) => {
      const v = toward(spots[2 * i], spots[2 * i + 1]);
      if (dot(v, axes.out) < 0) return;
      g.beginPath();
      g.arc(MIDDLE + RADIUS * dot(v, axes.right), MIDDLE - RADIUS * dot(v, axes.up), radius, 0, TAU);
      g.fillStyle = colour;
      g.fill();
    };
    for (let i = 0; i < live.satellites.length; i++) {
      if (!Number.isNaN(now[3 * i])) dotAt(i, i === followed ? 2 : 1, marks(theme, suns[i]).satellite);
    }
    const i = live.satellites.length;
    if (place) dotAt(i, 2.4, marks(theme, suns[i]).place);
  };
}
