import "server-only";
import sharp from "sharp";
import { coverFocus, type Focus } from "./cover-focus";
import { BRAND_TONE, type Tone } from "./dress";
import { mediaUrl } from "./site-metadata";

type Cover = { tones: Tone[]; focus?: Focus };

const remembered = new Map<string, Promise<Cover>>();

// reads through the media address, since the API answers picture requests with an empty body
export function readCover(url: string): Promise<Cover> {
  const known = remembered.get(url);
  if (known) return known;
  const reading = read(url).catch(() => {
    remembered.delete(url);
    return { tones: [BRAND_TONE] };
  });
  remembered.set(url, reading);
  return reading;
}

export async function coverTones(url: string | undefined): Promise<Tone[]> {
  return url ? (await readCover(url)).tones : [BRAND_TONE];
}

async function read(url: string): Promise<Cover> {
  const answer = await fetch(new URL(url, mediaUrl));
  if (!answer.ok) return { tones: [BRAND_TONE] };
  const image = sharp(Buffer.from(await answer.arrayBuffer()));
  const focus = await coverFocus(image);
  const { data } = await image
    .resize(48, 48, { fit: "fill" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bins = Array.from({ length: 24 }, () => ({
    weight: 0,
    x: 0,
    y: 0,
    c: 0,
  }));
  for (let at = 0; at < data.length; at += 3) {
    const [light, chroma, hue] = oklch(data[at], data[at + 1], data[at + 2]);
    if (chroma < 0.035 || light < 0.18 || light > 0.96) continue;
    const bin = bins[Math.floor(hue / 15) % 24];
    const weight = chroma * chroma;
    bin.weight += weight;
    bin.x += Math.cos((hue * Math.PI) / 180) * weight;
    bin.y += Math.sin((hue * Math.PI) / 180) * weight;
    bin.c += chroma * weight;
  }
  const tones: Tone[] = [];
  for (const bin of bins.sort((a, b) => b.weight - a.weight)) {
    if (!bin.weight || bin.weight < bins[0].weight * 0.04) break;
    const hue = ((Math.atan2(bin.y, bin.x) * 180) / Math.PI + 360) % 360;
    const near = tones.some((tone) => {
      const gap = Math.abs(tone.hue - hue);
      return Math.min(gap, 360 - gap) < 28;
    });
    if (!near) tones.push({ hue, chroma: Math.max(0.07, bin.c / bin.weight) });
    if (tones.length === 5) break;
  }
  return {
    tones: tones.length ? tones : [{ hue: 293, chroma: 0.02 }],
    focus,
  };
}

function oklch(red: number, green: number, blue: number) {
  const linear = (value: number) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  };
  const r = linear(red);
  const g = linear(green);
  const b = linear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(x, y),
    ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
  ];
}
