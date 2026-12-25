import { hexOf, type Lch, lchOfHex } from "./oklab";

export type Dye = [tip: string, heart: string];
type Dyed = "strong" | "second" | "pale" | "deep";
export type Dyes = Record<Dyed, Dye> & { leaf: string };

export const NO_COVER: Dyes = {
  strong: ["#8a5cf6", "#4c2bb0"],
  second: ["#c9a4ff", "#8a5cf6"],
  pale: ["#f3eefc", "#cdb8f5"],
  deep: ["#3d2a86", "#6a4fd0"],
  leaf: "#46605a",
};

const within = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

// what a petal has to be dyed with to end up looking like one chosen color
export function petalOf(hex: string): Dye {
  const [light, chroma, hue] = lchOfHex(hex);
  return [
    hexOf([Math.min(0.97, light * 1.04 + 0.03), chroma * 1.12, hue]),
    hexOf([
      light * 0.74,
      Math.min(0.25, chroma * 1.45 + (chroma > 0.01 ? 0.012 : 0)),
      hue - 0.1,
    ]),
  ];
}

export const deepOf = (hex: string) => deep(lchOfHex(hex), false);
export const leafOf = (hex: string) => leaf(lchOfHex(hex)[2]);

function deep([light, chroma, hue]: Lch, gray: boolean): Dye {
  const [dark, rich] = [
    within(light, 0.3, 0.4),
    gray ? chroma : Math.min(chroma * 1.4 + 0.03, 0.16),
  ];
  return [
    hexOf([dark, rich, hue]),
    hexOf([dark + 0.16, Math.min(rich * 1.3 + 0.02, 0.2), hue]),
  ];
}

const leaf = (hue: number) =>
  hexOf([
    0.44,
    0.05,
    Math.atan2(
      0.045 * Math.sin(2.45) + 0.012 * Math.sin(hue),
      0.045 * Math.cos(2.45) + 0.012 * Math.cos(hue),
    ),
  ]);

export type Found = { lch: Lch; share: number };

const gap = (one: number, other: number) =>
  Math.abs(
    ((((one - other + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) %
      (2 * Math.PI)) -
      Math.PI,
  );

const best = (from: Found[], worth: (one: Found) => number) =>
  from.reduce((one, other) => (worth(other) > worth(one) ? other : one));

export function dyesOf(found: Found[]): Dyes {
  if (found.length < 3) return NO_COVER;
  const strongest = best(found, ({ lch: [light, chroma, hue], share }) => {
    const skin = hue > 0.9 && hue < 2 && chroma < 0.1;
    return (
      share ** 0.45 *
      (Math.min(chroma, 0.2) + 0.012) *
      (light > 0.32 ? 1 : 0.55) *
      (skin ? 0.78 : 1)
    );
  });
  const [light, , hue] = strongest.lch;
  const next = best(
    found.filter((one) => one !== strongest),
    ({ lch: [l, c, h], share }) =>
      share ** 0.35 *
      (Math.min(c, 0.18) + 0.02) *
      (0.25 + Math.min(gap(h, hue), 1.6) + Math.abs(l - light) * 0.8),
  );
  const palest = best(found, ({ lch: [l], share }) => l * (0.6 + share));
  const darkest = best(
    found,
    ({ lch: [l, c] }) =>
      (l > 0.12 ? 0 : -9) - l * (1.2 - Math.min(c, 0.15) * 3),
  );
  const gray = Math.max(...found.map((one) => one.lch[1])) < 0.045;
  const petal = (
    { lch: [l, c, h] }: Found,
    [low, high]: [number, number],
    boost: number,
    least: number,
  ): Lch => [
    within(l, low, high),
    Math.min(Math.max(c * boost, gray ? 0 : least), 0.25),
    h,
  ];
  const a = petal(strongest, [0.5, 0.74], 1.35, 0.1);
  const b = petal(next, [0.48, 0.84], 1.25, 0.05);
  const [paleLight, paleChroma, paleHue] = palest.lch;
  const p: Lch = [
    within(paleLight + 0.08, 0.9, 0.955),
    Math.min(paleChroma, 0.035),
    paleHue,
  ];
  const [dark, chroma, deepHue] = darkest.lch;
  return {
    strong: [hexOf(a), hexOf([a[0] * 0.62, a[1] * 0.95, a[2] - 0.12])],
    second: [hexOf(b), hexOf([b[0] - 0.16, b[1] * 1.1, b[2]])],
    pale: [hexOf(p), hexOf([p[0] - 0.12, Math.min(a[1] * 0.55, 0.1), a[2]])],
    deep: deep([dark, chroma, chroma > 0.02 ? deepHue : hue], gray),
    leaf: leaf(a[2]),
  };
}
