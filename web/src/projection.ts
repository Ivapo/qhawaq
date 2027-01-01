// The map's projection and what part of it is in the window. Miller's: across, the longitude; up, a
// stretched latitude. Both in degrees, so one scale serves both: pixels to a degree of longitude.
// `docs/models/reach.md` says what the map does to an area near the poles.

const RAD = Math.PI / 180;

export const up = (latitude: number) =>
  (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * latitude * RAD))) / RAD;
export const latitudeAt = (y: number) => (2.5 * (Math.atan(Math.exp(0.8 * y * RAD)) - Math.PI / 4)) / RAD;

/** How far up the North Pole is. */
export const TOP = up(90);

/** The same longitude, at most half a turn from another. */
export const near = (longitude: number, other: number) =>
  longitude - 360 * Math.round((longitude - other) / 360);

const clamp = (x: number, least: number, most: number) => Math.max(least, Math.min(most, x));

export interface Size {
  w: number;
  h: number;
}

/** The middle of the window, and pixels to a degree. */
export interface View {
  lon: number;
  y: number;
  k: number;
}

export const smallest = (size: Size) => size.w / 360;
export const LARGEST = 120;
/** The scale at which the map fills the window. */
export const filling = (size: Size) => Math.max(size.w / 360, size.h / (2 * TOP));

export const across = (size: Size, view: View, longitude: number) =>
  size.w / 2 + (near(longitude, view.lon) - view.lon) * view.k;
export const down = (size: Size, view: View, latitude: number) =>
  size.h / 2 - (up(latitude) - view.y) * view.k;

/** The place under a pixel, or `null` past the poles. */
export function under(size: Size, view: View, x: number, y: number): [number, number] | null {
  const height = view.y - (y - size.h / 2) / view.k;
  if (Math.abs(height) > TOP) return null;
  return [latitudeAt(height), near(view.lon + (x - size.w / 2) / view.k, 0)];
}

/** Holds the map in the window. Once it has been moved, a little can be seen past the poles, so that a
 * place far north can be brought to the middle. `far` is how far from the equator it may be in any case:
 * a satellite can take the map farther, and a hand that touches it then must not make it jump. */
export function hold(view: View, size: Size, moved: boolean, far = 0): View {
  const k = clamp(view.k, smallest(size), LARGEST);
  const half = size.h / 2 / k;
  const edge = half >= TOP ? 0 : TOP - half + (moved ? Math.min(60, 0.7 * half) : 0);
  const most = Math.max(edge, Math.abs(far));
  return { lon: near(view.lon, 0), y: clamp(view.y, -most, most), k };
}

export const firstView = (size: Size) => hold({ lon: 12, y: up(14), k: filling(size) }, size, false);

/** Scales by `factor` and keeps the place under a pixel where it is. */
export function zoomed(view: View, size: Size, factor: number, x: number, y: number): View {
  const k = clamp(view.k * factor, smallest(size), LARGEST);
  const [dx, dy] = [x - size.w / 2, y - size.h / 2];
  const moved = { lon: view.lon + dx / view.k - dx / k, y: view.y - dy / view.k + dy / k, k };
  return hold(moved, size, true, view.y);
}

/** About 3,300 km across the window, or across 1.35 times its height where that is less. */
export const closeScale = (size: Size, latitude: number) =>
  (Math.min(size.w, 1.35 * size.h) * 111 * Math.max(0.12, Math.cos(latitude * RAD))) / 3300;

/** On the way from one view to another, from 0 to 1. */
export function between(a: View, b: View, way: number): View {
  const s = way * way * (3 - 2 * way);
  return {
    lon: a.lon + (near(b.lon, a.lon) - a.lon) * s,
    y: a.y + (b.y - a.y) * s,
    k: a.k * (b.k / a.k) ** s,
  };
}
