import type { CSSProperties } from "react";
import { BRAND_TONE, LETTERINGS, type Tone } from "./dress";
import {
  COLORS,
  FLOWERS,
  type Flower,
  FULL,
  PLANTING,
  type Planting,
  SIDES,
} from "./garden";
import { degrees, lchOfHex } from "./oklab";

export const LAYOUTS = {
  side: "Side by side",
  sidebar: "Sidebar",
  center: "Centered",
  banner: "Banner",
} as const;
export type Layout = keyof typeof LAYOUTS;

export const SHAPES = {
  original: "Original",
  tall: "Tall",
  square: "Square",
  wide: "Wide",
  circle: "Circle",
} as const;

export const FRAMES = {
  none: "None",
  line: "Line",
  double: "Double",
  mat: "Photo",
  thick: "Thick",
} as const;

export const SHADES = { dark: "Dark", dim: "Dim", light: "Light" } as const;

export const EFFECTS = {
  none: "None",
  snow: "Snow",
  rain: "Rain",
  petals: "Petals",
  embers: "Embers",
  dust: "Dust",
} as const;
export type Effect = keyof typeof EFFECTS;

// what a supporter can put over a page, with the creator's own look kept under it
export const WORN = { none: "None", garden: "Garden" } as const;
export type Worn = keyof typeof WORN;

export const READING = {
  plain: { label: "Plain", family: "var(--font-onest)", size: 1 },
  serif: { label: "Serif", family: "var(--font-mincho)", size: 1 },
  mono: { label: "Mono", family: "var(--font-machine)", size: 0.94 },
} as const;

export const DISPLAYS = {
  greetings: { one: "One at a time", chat: "Chat", all: "List" },
  gallery: { row: "Row", grid: "Grid", slides: "Slideshow" },
  lorebook: { cards: "Previews", names: "Names" },
  entries: { cards: "Previews", names: "Names" },
} as const;
export type Display = {
  [Key in keyof typeof DISPLAYS]: keyof (typeof DISPLAYS)[Key];
};

export type Added =
  | { id: string; kind: "quote"; line: string; picture?: string }
  | { id: string; kind: "picture"; picture?: string; caption: string }
  | {
      id: string;
      kind: "text";
      title: string;
      text: string;
      picture?: string;
      // writing that came with the work, such as an extension's README
      guide?: boolean;
    }
  | {
      id: string;
      kind: "cast";
      title: string;
      people: { entry: string; picture?: string }[];
    };

export type Style = {
  font: keyof typeof LETTERINGS;
  reading: keyof typeof READING;
  accent?: Tone;
  tint?: Tone;
  shade: keyof typeof SHADES;
  backdrop?: string;
  tiled: boolean;
  dim: number;
  boxes: "none" | "solid" | "clear";
  corners: "round" | "square";
  frame: keyof typeof FRAMES;
  effect: Effect;
};

export type PageTheme = {
  worn: Worn;
  garden: Planting;
  style: Style;
  layout: Layout;
  flip: boolean;
  size: number;
  top?: string;
  at?: { x: number; y: number };
  zoom: number;
  shape: keyof typeof SHAPES;
  titleSize: number;
  display: Display;
  bands: Record<string, string>;
  hidden: string[];
  order: string[];
  added: Added[];
  greetings: Record<string, string>;
  chapters: Record<string, string>;
  captions: Record<string, string>;
  faces: Record<string, string>;
  passage?: string;
  models?: string;
  reply?: string;
  twin?: string;
};

const PLAIN: Style = {
  font: "plain",
  reading: "plain",
  shade: "dark",
  tiled: false,
  dim: 0.6,
  boxes: "none",
  corners: "round",
  frame: "none",
  effect: "none",
};

export const FIRST: PageTheme = {
  worn: "none",
  garden: PLANTING,
  style: PLAIN,
  layout: "side",
  flip: false,
  size: 35,
  zoom: 1,
  shape: "original",
  titleSize: 100,
  display: {
    greetings: "one",
    gallery: "row",
    lorebook: "cards",
    entries: "cards",
  },
  bands: {},
  hidden: [],
  order: [],
  added: [],
  greetings: {},
  chapters: {},
  captions: {},
  faces: {},
};

export type Guide = Extract<Added, { kind: "text" }>;
export const isGuide = (one: Added): one is Guide =>
  one.kind === "text" && Boolean(one.guide);

// a character or lorebook has no guide of its own, so there each of these is a section like any other
export const drawsGuide = (type: string) =>
  type !== "character" && type !== "lorebook";

// a page put back to a usual look keeps the writing that came with the work
export function withGuide(look: PageTheme, from: PageTheme): PageTheme {
  const added = from.added.filter(isGuide);
  const ids = added.map((one) => one.id);
  return {
    ...look,
    added: [...added, ...look.added.filter((one) => !ids.includes(one.id))],
    hidden: [...look.hidden, ...from.hidden.filter((id) => ids.includes(id))],
  };
}

// the creator's own order, with anything they have not placed where it usually goes
export function sectionsOf(
  theme: PageTheme,
  built: { id: string; last?: boolean }[],
  guided = false,
): string[] {
  const there = [
    ...built.filter((one) => !one.last),
    ...theme.added.filter((one) => !guided || !isGuide(one)),
    ...built.filter((one) => one.last),
  ].map((one) => one.id);
  const placed = theme.order.filter((id) => there.includes(id));
  return [...placed, ...there.filter((id) => !placed.includes(id))];
}

const lch = (light: number, chroma: number, hue: number) =>
  `oklch(${light} ${Math.max(0, chroma).toFixed(3)} ${Math.round(hue)})`;

export const swatch = (tone: Tone) =>
  lch(0.6, Math.min(tone.chroma, 0.2), tone.hue);

// lightness and share of the background color for each surface, then the site's own black
const GROUNDS = {
  field: { dark: 0.17, dim: 0.27, light: 0.965, share: 0.34, own: "#090909" },
  plane: { dark: 0.225, dim: 0.325, light: 0.995, share: 0.36, own: "#151515" },
  inset: { dark: 0.195, dim: 0.295, light: 0.935, share: 0.32, own: "#0f0f0f" },
  fill: { dark: 0.28, dim: 0.38, light: 0.9, share: 0.38, own: "#1f1f1f" },
  "fill-hover": {
    dark: 0.34,
    dim: 0.43,
    light: 0.86,
    share: 0.4,
    own: "#2c2c2c",
  },
  deep: { dark: 0.33, dim: 0.42, light: 0.86, share: 0.4, own: "#2a2a2a" },
  rule: { dark: 0.32, dim: 0.42, light: 0.87, share: 0.36, own: "#262626" },
  edge: { dark: 0.42, dim: 0.53, light: 0.74, share: 0.36, own: "#404040" },
  mute: { dark: 0.77, dim: 0.83, light: 0.45, share: 0.16, own: "#a3a3a3" },
  ink: { dark: 1, dim: 1, light: 0.2, share: 0.16, own: "#ffffff" },
} as const;

const ACCENTS = {
  dark: { text: 0.82, wash: 0.3, band: 0.27 },
  dim: { text: 0.87, wash: 0.4, band: 0.37 },
  light: { text: 0.46, wash: 0.9, band: 0.89 },
} as const;

// inline color-scheme does not switch the compiled light-dark()
export function themeStyle(look: Partial<Style>): CSSProperties {
  const style = { ...PLAIN, ...look };
  const { accent = BRAND_TONE, shade, tint } = style;
  const font = LETTERINGS[style.font];
  const reading = READING[style.reading];
  const light = shade === "light";
  const chroma = tint ? Math.min(tint.chroma, 0.16) * (light ? 0.45 : 1) : 0;
  const strength = Math.min(accent.chroma, 0.21);
  const tone = ACCENTS[shade];
  const site = (name: string, value: string) =>
    style.accent ? value : `var(--${name}, ${value})`;
  const grounds = Object.entries(GROUNDS).map(([name, one]) => [
    `--v-${name}`,
    !tint && shade === "dark"
      ? one.own
      : lch(
          one[shade],
          one[shade] === 1 ? 0 : chroma * one.share,
          tint?.hue ?? 0,
        ),
  ]);
  return {
    ...Object.fromEntries(grounds),
    colorScheme: light ? "light" : "dark",
    "--lightningcss-light": light ? "initial" : "/**/",
    "--lightningcss-dark": light ? "/**/" : "initial",
    "--v-accent": site(
      light ? "deep" : "own-accent",
      shade === "dark" && !style.accent
        ? "#b89aff"
        : lch(tone.text, Math.min(strength, light ? 0.16 : 0.12), accent.hue),
    ),
    "--v-action": site(
      "own",
      style.accent ? lch(0.5, strength, accent.hue) : "#7c3aed",
    ),
    "--v-action-hover": site(
      light ? "deep" : "own-hover",
      style.accent ? lch(0.45, strength, accent.hue) : "#8b4df5",
    ),
    "--v-accent-wash": site(
      light ? "own-tint" : "own-wash",
      lch(tone.wash, strength * 0.4, accent.hue),
    ),
    "--v-stop": light ? "#a12645" : "#ffa6bc",
    "--v-stop-wash": light ? "#ffeaf0" : "#3a1b24",
    "--band": lch(
      tone.band,
      Math.min(strength, 0.13) * (light ? 0.4 : 0.75),
      accent.hue,
    ),
    "--corner": style.corners === "square" ? "0px" : "12px",
    "--dress-family": font.family,
    "--dress-weight": font.weight,
    "--dress-size": font.size,
    "--reading": reading.family,
    "--reading-size": `${reading.size * 1.0625}rem`,
  } as CSSProperties;
}

export function toneOf(hex: string): Tone {
  const [, chroma, hue] = lchOfHex(hex);
  return { hue: degrees(hue), chroma };
}

export type Asked = Record<string, string | string[] | undefined>;

// the page a visitor lands on: the layout the address asks for, or the look that was kept
export function startingTheme(asked: Asked, kept?: unknown): PageTheme {
  const wanted = Object.keys(LAYOUTS).find(
    (one) =>
      LAYOUTS[one as Layout].toLowerCase().replace(/ /g, "-") === asked.layout,
  );
  const own = readKept(kept);
  const look = wanted
    ? withGuide({ ...FIRST, layout: wanted as Layout }, own)
    : own;
  return Object.hasOwn(WORN, String(asked.theme))
    ? { ...look, worn: asked.theme as Worn }
    : look;
}

const flowerOf = (named: unknown) =>
  Object.hasOwn(FLOWERS, String(named)) ? (named as Flower) : undefined;

const HEX = /^#[0-9a-f]{6}$/i;

const plantingOf = (kept?: Partial<Planting>): Planting => ({
  ...fit(PLANTING, kept),
  beside: flowerOf(kept?.beside),
  colors: Object.fromEntries(
    COLORS.flatMap((one) => {
      const color = kept?.colors?.[one];
      return HEX.test(String(color)) ? [[one, color]] : [];
    }),
  ),
  flower: flowerOf(kept?.flower),
});

// pictures and writing stay with their page
export function savedFrom(theme: PageTheme, whole = true): object {
  const { flip, garden, layout, shape, size, style, titleSize, worn } =
    readKept(theme);
  const { backdrop: _, ...rest } = style;
  return whole
    ? { style: rest, titleSize, worn, garden, layout, flip, size, shape }
    : { style: rest, titleSize };
}

// a style saved from a profile has no layout
export function wearing(
  theme: PageTheme,
  saved: object,
  whole = true,
): PageTheme {
  const { flip, garden, layout, shape, size, style, titleSize, worn } =
    readKept(saved);
  return {
    ...theme,
    style: { ...style, backdrop: theme.style.backdrop },
    titleSize,
    ...(whole ? { worn } : null),
    ...(whole && "layout" in saved
      ? { flip, garden, layout, shape, size }
      : null),
  };
}

export const isWearing = (theme: PageTheme, saved: object, whole = true) =>
  JSON.stringify(savedFrom(theme, whole)) ===
  JSON.stringify(savedFrom(wearing(theme, saved, whole), whole));

type Plain = Record<string, unknown>;

const CHOICES: Record<string, object> = {
  worn: WORN,
  layout: LAYOUTS,
  shape: SHAPES,
  font: LETTERINGS,
  reading: READING,
  shade: SHADES,
  frame: FRAMES,
  effect: EFFECTS,
  boxes: { none: 1, solid: 1, clear: 1 },
  corners: { round: 1, square: 1 },
  full: FULL,
  side: SIDES,
  ...DISPLAYS,
};

// takes each kept setting only when the page still has it, and the usual one otherwise
function fit<Shape extends object>(usual: Shape, kept: unknown): Shape {
  if (typeof kept !== "object" || !kept) return usual;
  const given = kept as Plain;
  const entries = Object.entries(usual).map(([key, own]) => {
    const value = given[key];
    const fits =
      typeof value === typeof own &&
      Array.isArray(value) === Array.isArray(own) &&
      (typeof own !== "string" ||
        !CHOICES[key] ||
        Object.hasOwn(CHOICES[key], String(value)));
    return [key, fits ? value : own];
  });
  return Object.fromEntries(entries) as Shape;
}

export function readKept(look?: unknown): PageTheme {
  if (typeof look !== "object" || !look || Array.isArray(look)) return FIRST;
  const kept = look as PageTheme;
  const { at, models, passage, reply, style, top, twin } = kept;
  return {
    ...fit(FIRST, kept),
    at,
    garden: plantingOf(kept.garden),
    models,
    passage,
    reply,
    top,
    twin,
    display: fit(FIRST.display, kept.display),
    style: {
      ...fit(PLAIN, style),
      accent: style?.accent,
      backdrop: style?.backdrop,
      tint: style?.tint,
    },
  };
}
