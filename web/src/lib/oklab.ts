export type Lab = [light: number, a: number, b: number];
export type Lch = [light: number, chroma: number, hue: number];

const linear = (part: number) =>
  part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
const screen = (part: number) =>
  part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055;

// red, green and blue run from 0 to 255
export function labOf(red: number, green: number, blue: number): Lab {
  const [r, g, b] = [red, green, blue].map((one) => linear(one / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export const lchOf = ([light, a, b]: Lab): Lch => [
  light,
  Math.hypot(a, b),
  Math.atan2(b, a),
];

export const degrees = (hue: number) => ((hue * 180) / Math.PI + 360) % 360;

const partsOf = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

export const linearOf = (hex: string) =>
  partsOf(hex).map((one) => linear(one / 255));

export const lchOfHex = (hex: string): Lch => {
  const [red, green, blue] = partsOf(hex);
  return lchOf(labOf(red, green, blue));
};

function rgbOf([light, chroma, hue]: Lch) {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

// a color too strong for a screen is pulled in until the screen can show it
export function hexOf([light, chroma, hue]: Lch): string {
  let near = chroma;
  let parts = rgbOf([light, near, hue]);
  while (near > 0.001 && parts.some((one) => one < -0.002 || one > 1.002)) {
    near *= 0.95;
    parts = rgbOf([light, near, hue]);
  }
  return `#${parts
    .map((one) =>
      Math.round(screen(Math.min(1, Math.max(0, one))) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
