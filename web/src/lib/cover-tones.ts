import "server-only";
import sharp from "sharp";
import { coverFocus, type Focus } from "./cover-focus";
import { BRAND_TONE, type Tone } from "./dress";
import { degrees, labOf, lchOf } from "./oklab";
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
    const [light, chroma, turn] = lchOf(
      labOf(data[at], data[at + 1], data[at + 2]),
    );
    if (chroma < 0.035 || light < 0.18 || light > 0.96) continue;
    const bin = bins[Math.floor(degrees(turn) / 15) % 24];
    const weight = chroma * chroma;
    bin.weight += weight;
    bin.x += Math.cos(turn) * weight;
    bin.y += Math.sin(turn) * weight;
    bin.c += chroma * weight;
  }
  const tones: Tone[] = [];
  for (const bin of bins.sort((a, b) => b.weight - a.weight)) {
    if (!bin.weight || bin.weight < bins[0].weight * 0.04) break;
    const hue = degrees(Math.atan2(bin.y, bin.x));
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
