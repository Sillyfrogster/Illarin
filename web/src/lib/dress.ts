import type { CSSProperties } from "react";

export type Tone = { hue: number; chroma: number };

export const LETTERINGS = {
  plain: { label: "Plain", family: "var(--font-onest)", weight: 600, size: 1 },
  storybook: {
    label: "Storybook",
    family: "var(--font-storybook)",
    weight: 400,
    size: 1,
  },
  elegant: {
    label: "Elegant",
    family: "var(--font-elegant)",
    weight: 500,
    size: 1.18,
  },
  gothic: {
    label: "Gothic",
    family: "var(--font-gothic)",
    weight: 500,
    size: 1.2,
  },
  machine: {
    label: "Machine",
    family: "var(--font-machine)",
    weight: 600,
    size: 0.98,
  },
  pixel: { label: "Pixel", family: "var(--font-pixel)", weight: 500, size: 1 },
  brush: {
    label: "Brush",
    family: "var(--font-brush)",
    weight: 400,
    size: 1.1,
  },
  mincho: {
    label: "Mincho",
    family: "var(--font-mincho)",
    weight: 700,
    size: 0.94,
  },
  pop: { label: "Pop", family: "var(--font-pop)", weight: 400, size: 0.88 },
} as const;

export const FRAMES = {
  block: "Color block",
  plain: "Plain",
  line: "Double line",
  film: "Film strip",
  tape: "Taped photo",
} as const;

export const PATTERNS = {
  none: "None",
  dots: "Dots",
  stripes: "Stripes",
  checks: "Checks",
  stars: "Stars",
  petals: "Petals",
  waves: "Waves",
} as const;

export const GROUNDS = {
  black: "Black",
  tint: "Tinted",
  picture: "Your picture",
} as const;

export const LAYOUTS = {
  right: "Picture right",
  left: "Picture left",
  center: "Picture centered",
} as const;

export type Dress = {
  tone: number;
  lettering: keyof typeof LETTERINGS;
  frame: keyof typeof FRAMES;
  pattern: keyof typeof PATTERNS;
  ground: keyof typeof GROUNDS;
  layout: keyof typeof LAYOUTS;
};

export const DEFAULT_DRESS: Dress = {
  tone: 0,
  lettering: "plain",
  frame: "block",
  pattern: "none",
  ground: "tint",
  layout: "right",
};

export const BRAND_TONE: Tone = { hue: 293, chroma: 0.17 };

const lch = (light: number, chroma: number, hue: number) =>
  `oklch(${light} ${Math.max(0, chroma).toFixed(3)} ${Math.round(hue)})`;

export function dressStyle(dress: Dress, tones: Tone[]): CSSProperties {
  const tone = tones[dress.tone] ?? tones[0] ?? BRAND_TONE;
  const { hue } = tone;
  const strength = Math.min(tone.chroma, 0.17);
  const faint = strength * 0.16;
  const black = dress.ground === "black";
  const lettering = LETTERINGS[dress.lettering];
  return {
    "--v-field": black ? "#090909" : lch(0.145, faint * 0.55, hue),
    "--v-plane": lch(0.195, faint * 0.7, hue),
    "--v-inset": lch(0.185, faint, hue),
    "--v-fill": lch(0.235, faint, hue),
    "--v-fill-hover": lch(0.295, faint * 1.5, hue),
    "--v-deep": lch(0.27, faint * 1.3, hue),
    "--v-rule": lch(0.36, faint * 1.5, hue),
    "--v-edge": lch(0.42, faint * 1.5, hue),
    "--v-mute": lch(0.735, faint, hue),
    "--v-accent": lch(0.83, Math.min(strength, 0.11), hue),
    "--v-accent-wash": lch(0.3, strength * 0.42, hue),
    "--v-action": lch(0.5, strength, hue),
    "--v-action-hover": lch(0.55, strength, hue),
    "--dress-block": lch(0.52, strength, hue),
    "--dress-family": lettering.family,
    "--dress-weight": lettering.weight,
    "--dress-size": lettering.size,
  } as CSSProperties;
}

const PLAIN_HUES = [293, 262, 325, 210, 350, 170];
const PLAIN_PATTERNS = ["dots", "stars", "petals", "waves", "stripes"] as const;

function hash(id: string) {
  let sum = 0;
  for (const letter of id)
    sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
  return sum;
}

export function plainLook(id: string) {
  const seed = hash(id);
  return {
    hue: PLAIN_HUES[seed % PLAIN_HUES.length],
    pattern: PLAIN_PATTERNS[seed % PLAIN_PATTERNS.length],
  };
}
