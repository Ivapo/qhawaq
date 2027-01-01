// The map on its canvas. Every position, elevation and outline comes from the engine; here degrees
// become pixels and colours.
//
// The ground is kept in layers, because it changes seldom: the day side and the lines over the night
// when the view moves, all of it together once a minute of the map's time, when the shade is asked
// for again. A frame lays that down and draws what moves on top.

import type { Corner, Engine, Reach, Utc } from "./engine";
import { type City, namedRank, type World } from "./places";
import { across, down, latitudeAt, near, type Size, smallest, TOP, up, type View } from "./projection";
import {
  depth,
  LIGHTS_BELOW,
  type Marks,
  marks,
  NIGHT_MARKS_BELOW,
  OUTLINE,
  rgb,
  type Theme,
} from "./theme";

const TAU = 2 * Math.PI;
const FONT = 'B612, "Helvetica Neue", Arial, sans-serif';

/** The table for the shade, over the whole map. */
const SHADE = { rows: 176, columns: 240 };
/** Seconds of the map's time after which the shade is asked for again. */
const SHADE_LASTS = 60;

/** A trail is this long, in this many pieces; zoomed in it is shorter. */
const TRAIL = { long: 420, short: 110, pieces: 12, shortFrom: 3 };

/** The path of the satellite that is followed: from 15 minutes ago to 100 ahead, every 30 s, asked
 * for again every 10 minutes. */
const PATH = { before: 900, step: 30, count: 231, lasts: 600 };

/** How near the pointer must be, in pixels. */
const NEAR = { city: 12, satellite: 13 };

export interface Scene {
  time: Utc;
  view: View;
  size: Size;
  /** Pixels of the screen to one of the page. */
  ratio: number;
  theme: Theme;
  names: boolean;
  place: { latitude: number; longitude: number; name: string } | null;
  /** The chosen chance is open at this moment. */
  lit: boolean;
  followed: number | null;
  /** The areas of the one that is followed. */
  reach: Reach | null;
}

/** Outlines in map degrees, drawn by scaling the canvas and not by working out each point again. */
interface Outlines {
  area: Path2D;
  /** Without the edges that only close an outline, along 180 deg and the bottom of the map. */
  edge: Path2D;
}

function outlines(lines: [number, number][][], closed: boolean): Outlines {
  const area = new Path2D();
  const edge = new Path2D();
  const seam = ([lon, lat]: [number, number]) => Math.abs(lon) > 179.8 || lat < -88;
  for (const line of lines) {
    for (const [i, point] of line.entries()) {
      const [x, y] = [point[0], -up(point[1])];
      if (i === 0) {
        area.moveTo(x, y);
        edge.moveTo(x, y);
        continue;
      }
      area.lineTo(x, y);
      if (seam(point) && seam(line[i - 1])) edge.moveTo(x, y);
      else edge.lineTo(x, y);
    }
    if (closed) area.closePath();
  }
  return { area, edge };
}

function layer(): CanvasRenderingContext2D {
  return document.createElement("canvas").getContext("2d")!;
}

export class WorldMap {
  /** Where the satellites in the window are, from the last frame: which one, x, y. */
  private drawn: [index: number, x: number, y: number][] = [];

  private readonly land: Outlines;
  private readonly lakes: Outlines;
  private readonly borders: Outlines;
  private readonly day = layer();
  private readonly over = layer();
  private readonly ground = layer();
  private readonly namesLayer = layer();
  private readonly shade = layer();
  private dayKey = "";
  private groundKey = "";
  /** The moment and the colour of the shade as it is painted. */
  private painted = "";
  private namesKey = "";

  private readonly latitudes: Float64Array;
  private readonly longitudes: Float64Array;
  /** Cities, then satellites, then the place: latitude, longitude, latitude, and so on. */
  private readonly points: Float64Array;
  private elevations: Float64Array = new Float64Array();
  private table: Float64Array = new Float64Array();
  private shadeTime = Number.NEGATIVE_INFINITY;
  private shadePlace: Scene["place"] = null;

  private trails: Float64Array[] = [];
  private trailTime = Number.NaN;
  private trailLength = 0;
  private path: { satellite: number; from: Utc; points: Float64Array } | null = null;
  /** Which of its points lie in the night, and the moment of the shade for which that holds. */
  private pathNight: { points: Float64Array; time: Utc; night: boolean[] } | null = null;
  private readonly widths = new Map<string, number>();
  private readonly glows = new Map<string, HTMLCanvasElement>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly engine: Engine,
    private readonly world: World,
    private readonly satellites: number,
    private readonly daylightLimit: number,
  ) {
    this.land = outlines(world.land, true);
    this.lakes = outlines(world.lakes, true);
    this.borders = outlines(world.borders, false);
    const { rows, columns } = SHADE;
    this.shade.canvas.width = columns;
    this.shade.canvas.height = rows;
    this.latitudes = Float64Array.from({ length: rows }, (_, i) =>
      latitudeAt(TOP - ((i + 0.5) / rows) * 2 * TOP),
    );
    this.longitudes = Float64Array.from({ length: columns }, (_, i) => ((i + 0.5) / columns) * 360 - 180);
    this.points = new Float64Array(2 * (world.places.length + satellites + 1));
    for (const [i, city] of world.places.entries()) {
      this.points[2 * i] = city[3];
      this.points[2 * i + 1] = city[2];
    }
  }

  draw(scene: Scene) {
    const { size, ratio, place } = scene;
    const [w, h] = [Math.round(size.w * ratio), Math.round(size.h * ratio)];
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const g = this.canvas.getContext("2d")!;
    const now = this.engine.ground_points(scene.time);
    this.askForShade(scene, now);
    this.drawGround(scene, w, h);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.ground.canvas, 0, 0);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);

    if (scene.followed !== null) {
      this.drawPath(g, scene, scene.followed);
      this.drawReach(g, scene, scene.followed);
    }
    this.drawTrails(g, scene, now);
    this.drawSatellites(g, scene, now);
    if (place) this.drawPlace(g, scene, place);
    if (scene.names) {
      this.drawNames(scene, w, h);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this.namesLayer.canvas, 0, 0);
    }
  }

  /** The satellite under a pixel, by the last frame. */
  satelliteAt(x: number, y: number): number | null {
    let best: number | null = null;
    let least = NEAR.satellite;
    for (const [index, sx, sy] of this.drawn) {
      const distance = Math.hypot(sx - x, sy - y);
      if (distance < least) [best, least] = [index, distance];
    }
    return best;
  }

  /** The city under a pixel, of those that are named at this scale. */
  cityAt({ view, size }: { view: View; size: Size }, x: number, y: number): City | null {
    const rank = namedRank(view.k, smallest(size));
    let best: City | null = null;
    let least = NEAR.city;
    for (const city of this.world.places) {
      if (city[4] > rank) break; // They are in order of rank.
      const distance = Math.hypot(across(size, view, city[2]) - x, down(size, view, city[3]) - y);
      if (distance < least) [best, least] = [city, distance];
    }
    return best;
  }

  /** Where a satellite was in the last frame, if it was in the window. */
  spot(satellite: number): { x: number; y: number; night: boolean } | null {
    const found = this.drawn.find(([index]) => index === satellite);
    if (!found) return null;
    return { x: found[1], y: found[2], night: this.night(this.world.places.length + satellite) };
  }

  /** Whether marks at the place have their night colours. */
  placeIsDark = () => this.night(this.world.places.length + this.satellites);
  cityIsDark = (city: City) => this.night(this.world.places.indexOf(city));

  private night(point: number): boolean {
    return this.elevations[point] < NIGHT_MARKS_BELOW;
  }

  private askForShade(scene: Scene, now: Float64Array) {
    const { time, place } = scene;
    if (Math.abs(time - this.shadeTime) <= SHADE_LASTS && place === this.shadePlace) return;
    this.shadeTime = time;
    this.shadePlace = place;
    this.table = this.engine.sun_elevations(time, this.latitudes, this.longitudes);
    const first = 2 * this.world.places.length;
    for (let i = 0; i < this.satellites; i++) {
      // A satellite with no position is not drawn. Its elevation is of no use, but must be a number.
      this.points[first + 2 * i] = now[3 * i] || 0;
      this.points[first + 2 * i + 1] = now[3 * i + 1] || 0;
    }
    this.points[first + 2 * this.satellites] = place?.latitude ?? 0;
    this.points[first + 2 * this.satellites + 1] = place?.longitude ?? 0;
    this.elevations = this.engine.sun_elevations_at(time, this.points);
    this.groundKey = "";
    this.namesKey = "";
  }

  private drawGround(scene: Scene, w: number, h: number) {
    const { theme, view, size, ratio } = scene;
    const key = [w, h, view.lon, view.y, view.k, theme.sea].join();
    if (key !== this.dayKey) {
      this.dayKey = key;
      this.groundKey = "";
      this.drawLand(scene, w, h);
    }
    if (key === this.groundKey) return;
    if (this.painted !== `${this.shadeTime} ${theme.night}`) this.paintShade(theme);
    this.groundKey = key;

    const g = this.ground;
    if (g.canvas.width !== w) g.canvas.width = w;
    if (g.canvas.height !== h) g.canvas.height = h;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.day.canvas, 0, 0);
    g.imageSmoothingQuality = "high";
    // Whole pixels, so that two copies of the map meet without a gap and without a double edge.
    const top = Math.round((size.h / 2 - (TOP - view.y) * view.k) * ratio);
    const bottom = Math.round((size.h / 2 + (TOP + view.y) * view.k) * ratio);
    const west = (turn: number) =>
      Math.round((size.w / 2 + (-180 + 360 * turn - view.lon) * view.k) * ratio);
    for (const turn of [-1, 0, 1]) {
      const [left, right] = [west(turn), west(turn + 1)];
      if (left >= w || right <= 0) continue;
      const { canvas } = this.shade;
      g.drawImage(canvas, left, top, right - left, bottom - top);
      // Past the poles there is no place. It is as dark there as at the pole.
      if (top > 0) g.drawImage(canvas, 0, 0, canvas.width, 1, left, 0, right - left, top);
      if (bottom < h) {
        g.drawImage(canvas, 0, canvas.height - 1, canvas.width, 1, left, bottom, right - left, h - bottom);
      }
    }
    g.drawImage(this.over.canvas, 0, 0);
    this.drawLights(scene);
  }

  /** The day side, and the thin land and coast that lie over the night. */
  private drawLand(scene: Scene, w: number, h: number) {
    const { theme, view, size, ratio } = scene;
    for (const g of [this.day, this.over]) {
      if (g.canvas.width !== w) g.canvas.width = w;
      if (g.canvas.height !== h) g.canvas.height = h;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, w, h);
      g.lineJoin = "round";
    }
    this.day.fillStyle = theme.sea;
    this.day.fillRect(0, 0, w, h);

    this.day.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.day.strokeStyle = theme.grid;
    this.day.lineWidth = 1;
    this.day.beginPath();
    const x = (lon: number) => size.w / 2 + (lon - view.lon) * view.k;
    for (let lon = -540; lon <= 540; lon += 30) {
      this.day.moveTo(x(lon), 0);
      this.day.lineTo(x(lon), size.h);
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      this.day.moveTo(0, down(size, view, lat));
      this.day.lineTo(size.w, down(size, view, lat));
    }
    this.day.stroke();

    const k = view.k;
    for (const turn of [-360, 0, 360]) {
      if (x(turn + 180) < -5 || x(turn - 180) > size.w + 5) continue;
      for (const g of [this.day, this.over]) {
        // The outlines are in degrees, so a line's width and its dashes are too.
        const s = k * ratio;
        g.setTransform(s, 0, 0, s, x(turn) * ratio, (size.h / 2 + view.y * k) * ratio);
      }
      const day = this.day;
      day.fillStyle = theme.land;
      day.fill(this.land.area, "evenodd");
      day.strokeStyle = theme.coast;
      day.lineWidth = 0.6 / k;
      day.setLineDash([]);
      day.stroke(this.land.edge);
      if (k > 5) {
        day.fillStyle = theme.sea;
        day.fill(this.lakes.area, "evenodd");
        day.lineWidth = 0.4 / k;
        day.stroke(this.lakes.edge);
      }
      day.strokeStyle = theme.border;
      day.lineWidth = 0.5 / k;
      day.setLineDash([3 / k, 3 / k]);
      day.stroke(this.borders.edge);

      const over = this.over;
      over.fillStyle = theme.overLand;
      over.fill(this.land.area, "evenodd");
      over.strokeStyle = theme.overCoast;
      over.lineWidth = 0.6 / k;
      over.setLineDash([]);
      over.stroke(this.land.edge);
      over.lineWidth = 0.5 / k;
      over.setLineDash([3 / k, 3 / k]);
      over.stroke(this.borders.edge);
    }
  }

  private paintShade(theme: Theme) {
    this.painted = `${this.shadeTime} ${theme.night}`;
    const { rows, columns } = SHADE;
    const image = this.shade.createImageData(columns, rows);
    const [r, g, b] = rgb(theme.night);
    for (let i = 0; i < rows * columns; i++) {
      image.data[4 * i] = r;
      image.data[4 * i + 1] = g;
      image.data[4 * i + 2] = b;
      image.data[4 * i + 3] = 255 * theme.nightOpacity * depth(this.table[i], this.daylightLimit);
    }
    this.shade.putImageData(image, 0, 0);
  }

  private drawLights({ view, size, ratio }: Scene) {
    const g = this.ground;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (const [i, city] of this.world.places.entries()) {
      const rank = city[4];
      if (rank > 7 && view.k < 10) break;
      if (this.elevations[i] >= LIGHTS_BELOW) continue;
      const x = across(size, view, city[2]);
      const y = down(size, view, city[3]);
      if (x < 0 || x > size.w || y < 0 || y > size.h) continue;
      const side = rank < 3 ? 1.9 : 1.1;
      g.fillStyle = rank < 3 ? "#ffd98cd0" : "#ffcf7a70";
      g.fillRect(x - side / 2, y - side / 2, side, side);
    }
  }

  private drawPath(g: CanvasRenderingContext2D, { time, view, size, theme }: Scene, satellite: number) {
    const from = Math.floor(time / PATH.lasts) * PATH.lasts - PATH.before;
    if (this.path?.satellite !== satellite || this.path.from !== from) {
      const points = this.engine.ground_track(satellite, from, PATH.step, PATH.count);
      this.path = { satellite, from, points };
    }
    const { points } = this.path;
    if (this.pathNight?.points !== points || this.pathNight.time !== this.shadeTime) {
      const where = new Float64Array(2 * PATH.count);
      for (let i = 0; i < PATH.count; i++) {
        where[2 * i] = points[3 * i] || 0;
        where[2 * i + 1] = points[3 * i + 1] || 0;
      }
      const heights = this.engine.sun_elevations_at(this.shadeTime, where);
      const night = Array.from(heights, (h) => h < NIGHT_MARKS_BELOW);
      this.pathNight = { points, time: this.shadeTime, night };
    }
    const { night } = this.pathNight;
    const [byDay, byNight] = [new Path2D(), new Path2D()];
    // Longitudes run on from point to point, and the whole is drawn again a turn to each side.
    for (const turn of [-360, 0, 360]) {
      let lon = Number.NaN;
      for (let i = 0; i < PATH.count; i++) {
        if (Number.isNaN(points[3 * i])) continue;
        const next = Number.isNaN(lon) ? points[3 * i + 1] : near(points[3 * i + 1], lon);
        const x = size.w / 2 + (next + turn - view.lon) * view.k;
        const y = down(size, view, points[3 * i]);
        // A line for the day and one for the night. Where one ends the other goes on.
        const line = night[i] ? byNight : byDay;
        if (Number.isNaN(lon)) line.moveTo(x, y);
        else {
          (night[i - 1] ? byNight : byDay).lineTo(x, y);
          if (night[i] !== night[i - 1]) line.moveTo(x, y);
        }
        lon = next;
      }
    }
    g.lineWidth = 0.8;
    g.setLineDash([2, 4]);
    for (const [line, colours] of [
      [byDay, theme.byDay],
      [byNight, theme.byNight],
    ] as const) {
      g.strokeStyle = `${colours.satellite}80`;
      g.stroke(line);
    }
    g.setLineDash([]);
  }

  private drawReach(g: CanvasRenderingContext2D, scene: Scene, satellite: number) {
    if (!scene.reach) return;
    const { allowed, good } = scene.reach;
    const colours = this.marksOf(scene.theme, this.world.places.length + satellite);
    for (const side of ["left", "right"] as const) {
      const outer = allowed[side];
      const inner = good[side];
      if (!outer || !inner) continue;
      const outerPath = this.closed(scene, outer);
      const innerPath = this.closed(scene, inner);
      const between = new Path2D(outerPath);
      between.addPath(innerPath);
      g.globalAlpha = colours.fill;
      g.fillStyle = colours.lower;
      g.fill(between, "evenodd");
      g.fillStyle = colours.good;
      g.fill(innerPath);
      g.globalAlpha = 1;
      g.lineJoin = "round";
      for (const [path, colour] of [
        [outerPath, colours.lower],
        [innerPath, colours.good],
      ] as const) {
        g.strokeStyle = OUTLINE;
        g.lineWidth = 3.4;
        g.stroke(path);
        g.strokeStyle = colour;
        g.lineWidth = 1.4;
        g.stroke(path);
      }
    }
  }

  /** An outline of the engine as pixels. Its longitudes run on, so all move by the same turn. */
  private closed({ view, size }: Scene, corners: Corner[]): Path2D {
    const path = new Path2D();
    const turn = near(corners[0][1], view.lon) - corners[0][1];
    for (const [latitude, longitude] of corners) {
      path.lineTo(size.w / 2 + (longitude + turn - view.lon) * view.k, down(size, view, latitude));
    }
    path.closePath();
    return path;
  }

  /** Thin lines to where the satellites were, fading out. All pieces of one age and colour are drawn
   * at once. */
  private drawTrails(g: CanvasRenderingContext2D, scene: Scene, now: Float64Array) {
    const { time, view, size, theme, followed } = scene;
    const length = view.k > TRAIL.shortFrom * smallest(size) ? TRAIL.short : TRAIL.long;
    const piece = length / TRAIL.pieces;
    if (!(Math.abs(time - this.trailTime) <= length / 60) || length !== this.trailLength) {
      this.trailTime = time;
      this.trailLength = length;
      this.trails = [];
      for (let k = 1; k <= TRAIL.pieces; k++) this.trails.push(this.engine.ground_points(time - k * piece));
    }
    const first = this.world.places.length;
    const groups = new Map<string, Path2D[]>();
    for (let i = 0; i < this.satellites; i++) {
      if (Number.isNaN(now[3 * i])) continue;
      const colour = this.marksOf(theme, first + i).satellite;
      const key = `${colour}${i === followed ? "+" : ""}`;
      let paths = groups.get(key);
      if (!paths) groups.set(key, (paths = this.trails.map(() => new Path2D())));
      let lon = near(now[3 * i + 1], view.lon);
      let x = size.w / 2 + (lon - view.lon) * view.k;
      let y = down(size, view, now[3 * i]);
      // From the middle of one piece to that of the next, bent round the point between them. Near the
      // poles straight pieces would show their corners.
      let [fromX, fromY] = [x, y];
      for (const [k, points] of this.trails.entries()) {
        if (Number.isNaN(points[3 * i])) break;
        lon = near(points[3 * i + 1], lon);
        const nextX = size.w / 2 + (lon - view.lon) * view.k;
        const nextY = down(size, view, points[3 * i]);
        const last = k === this.trails.length - 1;
        const [toX, toY] = last ? [nextX, nextY] : [(x + nextX) / 2, (y + nextY) / 2];
        paths[k].moveTo(fromX, fromY);
        paths[k].quadraticCurveTo(x, y, toX, toY);
        [fromX, fromY, x, y] = [toX, toY, nextX, nextY];
      }
    }
    for (const [key, paths] of groups) {
      const strong = key.endsWith("+");
      g.strokeStyle = strong ? key.slice(0, -1) : key;
      g.lineWidth = strong ? 1.2 : 0.8;
      for (const [k, path] of paths.entries()) {
        g.globalAlpha = (1 - k / TRAIL.pieces) * (strong ? 1 : 0.7);
        g.stroke(path);
      }
    }
    g.globalAlpha = 1;
  }

  private drawSatellites(g: CanvasRenderingContext2D, scene: Scene, now: Float64Array) {
    const { view, size, theme, followed } = scene;
    const first = this.world.places.length;
    this.drawn = [];
    for (let i = 0; i < this.satellites; i++) {
      if (Number.isNaN(now[3 * i])) continue;
      const x = across(size, view, now[3 * i + 1]);
      const y = down(size, view, now[3 * i]);
      if (x < -20 || x > size.w + 20 || y < -20 || y > size.h + 20) continue;
      this.drawn.push([i, x, y]);
      const chosen = i === followed;
      const colours = this.marksOf(theme, first + i);
      // By day on the light map a glow would be a smudge.
      if (colours !== theme.byDay || theme.byDay === theme.byNight) {
        const r = chosen ? 20 : 11;
        g.drawImage(this.glow(colours.satellite), x - r, y - r, 2 * r, 2 * r);
      }
      const r = chosen ? 4.2 : 2.3;
      if (colours.round) disc(g, x, y, r + 1, colours.round);
      disc(g, x, y, r, chosen ? colours.followed : colours.satellite);
      if (!chosen) continue;
      if (colours.round) ring(g, x, y, 8.5, 3.2, colours.round);
      ring(g, x, y, 8.5, 1.2, colours.satellite);
    }
  }

  /** An open ring. While the chosen chance is open it is filled, and a line comes from the satellite. */
  private drawPlace(g: CanvasRenderingContext2D, scene: Scene, place: NonNullable<Scene["place"]>) {
    const { view, size, theme, lit, followed } = scene;
    const colours = this.marksOf(theme, this.world.places.length + this.satellites);
    const x = across(size, view, place.longitude);
    const y = down(size, view, place.latitude);
    const from = followed === null ? null : this.spot(followed);
    if (lit && from) {
      g.strokeStyle = colours.place;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(from.x, from.y);
      g.lineTo(x, y);
      g.stroke();
    }
    const glow = lit ? 26 : 14;
    g.drawImage(this.glow(colours.place), x - glow, y - glow, 2 * glow, 2 * glow);
    const r = lit ? 6 : 4.5;
    disc(g, x, y, r + 2, OUTLINE);
    disc(g, x, y, r + 1, colours.place);
    if (!lit) disc(g, x, y, r - 1, colours.hollow);
  }

  private drawNames(scene: Scene, w: number, h: number) {
    const { view, size, ratio, theme, place } = scene;
    const key = [w, h, view.lon, view.y, view.k, theme.sea, place?.name].join();
    if (key === this.namesKey) return;
    this.namesKey = key;
    const g = this.namesLayer;
    if (g.canvas.width !== w) g.canvas.width = w;
    if (g.canvas.height !== h) g.canvas.height = h;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.font = `400 11.5px ${FONT}`;
    g.lineJoin = "round";
    g.lineWidth = 3;

    const rank = namedRank(view.k, smallest(size));
    const taken: [left: number, top: number, width: number][] = [];
    const free = (left: number, top: number, width: number) =>
      taken.every(([l, t, wide]) => left > l + wide + 6 || left + width + 6 < l || Math.abs(top - t) > 15);
    if (place) {
      const x = across(size, view, place.longitude);
      const y = down(size, view, place.latitude);
      taken.push([x - 12, y - 8, this.width(g, place.name) * 1.3 + 30]);
    }
    for (const [i, city] of this.world.places.entries()) {
      if (city[4] > rank) break;
      const x = across(size, view, city[2]);
      const y = down(size, view, city[3]);
      if (x < -40 || x > size.w || y < 0 || y > size.h + 10) continue;
      const width = this.width(g, city[0]);
      if (!free(x + 6, y - 8, width)) continue;
      taken.push([x + 6, y - 8, width]);
      const dark = this.night(i);
      const colours = dark ? theme.byNight : theme.byDay;
      g.strokeStyle = colours.halo;
      g.strokeText(city[0], x + 6, y + 4);
      g.fillStyle = colours.name;
      g.fillText(city[0], x + 6, y + 4);
      if (!dark) g.fillRect(x - 1, y - 1, 2, 2);
    }
  }

  private width(g: CanvasRenderingContext2D, name: string): number {
    let width = this.widths.get(name);
    if (width === undefined) this.widths.set(name, (width = g.measureText(name).width));
    return width;
  }

  private marksOf(theme: Theme, point: number): Marks {
    return marks(theme, this.elevations[point]);
  }

  private glow(colour: string): HTMLCanvasElement {
    const known = this.glows.get(colour);
    if (known) return known;
    const g = layer();
    g.canvas.width = g.canvas.height = 64;
    const light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, `${colour}a0`);
    light.addColorStop(0.25, `${colour}40`);
    light.addColorStop(1, `${colour}00`);
    g.fillStyle = light;
    g.fillRect(0, 0, 64, 64);
    this.glows.set(colour, g.canvas);
    return g.canvas;
  }
}

function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = colour;
  g.fill();
}

function ring(g: CanvasRenderingContext2D, x: number, y: number, r: number, width: number, colour: string) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.lineWidth = width;
  g.strokeStyle = colour;
  g.stroke();
}
