// Every colour of the page, in both themes, and how dusk falls. The build writes the ones that the
// style sheet needs into the page's head, so there is one table and no other.

export type ThemeName = "dark" | "light";

/** The colours of what is marked on the map. In the light theme night has its own. */
export interface Marks {
  satellite: string;
  /** The one that is followed. */
  followed: string;
  /** One pixel of it goes round a satellite. `null`: it needs none. */
  round: string | null;
  good: string;
  lower: string;
  /** How much of `good` and `lower` covers the ground inside an area. */
  fill: number;
  place: string;
  /** Inside the ring of a place that no satellite can image now. */
  hollow: string;
  name: string;
  halo: string;
}

export interface Theme {
  sea: string;
  land: string;
  coast: string;
  border: string;
  grid: string;
  /** Laid over at `nightOpacity` where the night is deepest. */
  night: string;
  nightOpacity: number;
  /** Land and coast again, thinly, over the night. */
  overLand: string;
  overCoast: string;
  byDay: Marks;
  byNight: Marks;
  strip: {
    day: string;
    night: string;
    goodByDay: string;
    lowerByDay: string;
    goodByNight: string;
    lowerByNight: string;
    /** The handle and the mark of the chosen chance, and the thin line round them. */
    chosen: string;
    round: string;
  };
  bandDay: string;
  bandNight: string;
  text: string;
  strong: string;
  soft: string;
  line: string;
  hover: string;
  card: string;
  footer: string;
  accent: string;
  onAccent: string;
  good: string;
  lower: string;
  shadow: string;
}

/** Round the place and the edges of an area. At dusk no single colour stands out on every ground. */
export const OUTLINE = "#040810";

const overNight: Marks = {
  satellite: "#3fe0f5",
  followed: "#ffffff",
  round: null,
  good: "#34d399",
  lower: "#fbbf24",
  fill: 0.42,
  place: "#ff8abb",
  hollow: "#0b1324",
  name: "#c4d0e4",
  halo: "#050b16b0",
};

export const THEMES: Record<ThemeName, Theme> = {
  dark: {
    sea: "#142744",
    land: "#33496a",
    coast: "#6f8bb3",
    border: "#5a739a",
    grid: "#ffffff0d",
    night: "#040810",
    nightOpacity: 0.86,
    overLand: "#8fb0e01a",
    overCoast: "#7f9cc870",
    byDay: overNight,
    byNight: overNight,
    strip: {
      day: "#52709c",
      night: "#0a1222",
      goodByDay: "#5ff0bb",
      lowerByDay: "#ffd35c",
      goodByNight: "#34d399",
      lowerByNight: "#fbbf24",
      chosen: "#ff8abb",
      round: OUTLINE,
    },
    bandDay: "#8fb1e0",
    bandNight: "#1b2a45",
    text: "#d8e0f0",
    strong: "#ffffff",
    soft: "#8a9bbd",
    line: "#263652",
    hover: "#94a3b81a",
    card: "#0b1324e0",
    footer: "#070e1a",
    accent: "#22d3ee",
    onAccent: "#04202a",
    good: "#34d399",
    lower: "#fbbf24",
    shadow: "0 12px 32px #0007",
  },
  light: {
    sea: "#cfdfe9",
    land: "#f3f5f1",
    coast: "#8ea3b6",
    border: "#a3b0c0",
    grid: "#ffffff80",
    night: "#142042",
    nightOpacity: 0.86,
    overLand: "#dfeaff17",
    overCoast: "#cfe0f580",
    byDay: {
      satellite: "#0c6b86",
      followed: "#0c6b86",
      round: OUTLINE,
      good: "#087a5c",
      lower: "#a86400",
      fill: 0.5,
      place: "#c2246c",
      hollow: "#ffffff",
      name: "#0f172a",
      halo: "#f8fbfce0",
    },
    byNight: { ...overNight, round: OUTLINE },
    strip: {
      day: "#d6e5ee",
      night: "#1b284e",
      goodByDay: "#087a5c",
      lowerByDay: "#a86400",
      goodByNight: "#34d399",
      lowerByNight: "#fbbf24",
      chosen: "#c2246c",
      round: "#ffffff",
    },
    bandDay: "#a9c6da",
    bandNight: "#1b284e",
    text: "#0f172a",
    strong: "#040810",
    soft: "#526174",
    line: "#d3dce7",
    hover: "#0f172a0d",
    card: "#ffffffeb",
    footer: "#ffffff",
    accent: "#0c6b86",
    onAccent: "#ffffff",
    good: "#087a5c",
    lower: "#a86400",
    shadow: "0 10px 28px #0f172a26",
  },
};

/** Marks take their night colours from this elevation of the Sun on. The shade is still thin at
 * sunset, and a colour changed there would stand on full day. */
export const NIGHT_MARKS_BELOW = -4;
export const marks = (theme: Theme, elevation: number): Marks =>
  elevation < NIGHT_MARKS_BELOW ? theme.byNight : theme.byDay;

/** Cities are lights from here on. */
export const LIGHTS_BELOW = -5;

/** How many degrees of the Sun it takes from the first shade to the deepest night. */
const DUSK = 9;

/** How deep the night is, from 0 to 1. It begins where the engine says that the day ends. */
export function depth(elevation: number, daylightLimit: number): number {
  const x = Math.min(1, Math.max(0, (daylightLimit - elevation) / DUSK));
  return x * x * (3 - 2 * x);
}

export type Rgb = [red: number, green: number, blue: number];

/** `#rrggbb` or `#rrggbbaa`. */
export function rgb(colour: string): Rgb {
  const part = (i: number) => Number.parseInt(colour.slice(i, i + 2), 16);
  return [part(1), part(3), part(5)];
}

/** The style sheet's names for the colours. */
export function variables(name: ThemeName): string {
  const t = THEMES[name];
  const list: Record<string, string> = {
    text: t.text,
    strong: t.strong,
    soft: t.soft,
    line: t.line,
    hover: t.hover,
    card: t.card,
    solid: t.card.slice(0, 7),
    footer: t.footer,
    accent: t.accent,
    "on-accent": t.onAccent,
    good: t.good,
    lower: t.lower,
    place: t.strip.chosen,
    "band-day": t.bandDay,
    "band-night": t.bandNight,
    shadow: t.shadow,
  };
  const colours = Object.entries(list).map(([k, v]) => `--${k}:${v}`);
  return [...colours, `color-scheme:${name}`].join(";");
}

/** Where the browser keeps the two choices. */
export const STORED = { theme: "qhawaq.theme", names: "qhawaq.names" };

export function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // This browser keeps nothing. The choice holds until the page is closed.
  }
}

export function remembered(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
