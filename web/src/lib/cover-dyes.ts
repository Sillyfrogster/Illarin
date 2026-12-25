import "server-only";
import sharp from "sharp";
import { type Dyes, dyesOf, type Found } from "./dyes";
import { type Lab, labOf, lchOf } from "./oklab";
import { mediaUrl } from "./site-metadata";

const KINDS = 9;
const ROUNDS = 18;
const COLOR = 2.6;

const remembered = new Map<string, Promise<Dyes>>();

export function coverDyes(url?: string): Promise<Dyes> {
  if (!url) return Promise.resolve(dyesOf([]));
  const known = remembered.get(url);
  if (known) return known;
  const reading = read(url)
    .then(dyesOf)
    .catch(() => {
      remembered.delete(url);
      return dyesOf([]);
    });
  remembered.set(url, reading);
  return reading;
}

async function read(url: string): Promise<Found[]> {
  const answer = await fetch(new URL(url, mediaUrl));
  if (!answer.ok) throw new Error("The cover couldn't be read.");
  const { data } = await sharp(Buffer.from(await answer.arrayBuffer()))
    .resize(96, 96, { fit: "inside" })
    .ensureAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const spots: { lab: Lab; weight: number }[] = [];
  for (let at = 0; at < data.length; at += 4) {
    const [light, a, b] = labOf(data[at], data[at + 1], data[at + 2]);
    const chroma = Math.min(Math.hypot(a, b), 0.2) / 0.2;
    const weight =
      (data[at + 3] / 255) * (0.12 + chroma) * (light < 0.16 ? 0.2 : 1);
    if (weight > 0.001)
      spots.push({ lab: [light, a * COLOR, b * COLOR], weight });
  }
  return grouped(spots);
}

function grouped(spots: { lab: Lab; weight: number }[]): Found[] {
  const middles = spread(spots);
  let sums: number[][] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    sums = middles.map(() => [0, 0, 0, 0]);
    for (const { lab, weight } of spots) {
      const sum = sums[nearest(middles, lab).at];
      for (let part = 0; part < 3; part += 1) sum[part] += lab[part] * weight;
      sum[3] += weight;
    }
    sums.forEach(([light, a, b, weight], at) => {
      if (weight) middles[at] = [light / weight, a / weight, b / weight];
    });
  }
  const all = spots.reduce((sum, { weight }) => sum + weight, 0);
  return middles.flatMap(([light, a, b], at) => {
    const share = sums[at][3] / all;
    return share ? { lch: lchOf([light, a / COLOR, b / COLOR]), share } : [];
  });
}

function spread(spots: { lab: Lab; weight: number }[]): Lab[] {
  if (!spots.length) return [];
  const first = spots.reduce((one, other) =>
    other.weight > one.weight ? other : one,
  );
  const middles = [first.lab];
  while (middles.length < Math.min(KINDS, spots.length)) {
    const next = spots.reduce(
      (far, { lab, weight }) => {
        const away = nearest(middles, lab).far * weight;
        return away > far.away ? { away, lab } : far;
      },
      { away: -1, lab: first.lab },
    );
    middles.push(next.lab);
  }
  return middles;
}

function nearest(middles: Lab[], [light, a, b]: Lab) {
  let at = 0;
  let far = Number.POSITIVE_INFINITY;
  middles.forEach((one, index) => {
    const away = (one[0] - light) ** 2 + (one[1] - a) ** 2 + (one[2] - b) ** 2;
    if (away < far) {
      far = away;
      at = index;
    }
  });
  return { at, far };
}
