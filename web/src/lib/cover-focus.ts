import type { Sharp } from "sharp";

export type Focus = { x: number; y: number };

const WIDE = 48;
const REACH = 6;

// where a face most likely is: skin beside dark lines, high in the picture and near its middle
function focusOf(
  data: ArrayLike<number>,
  width: number,
  height: number,
  step: number,
): Focus {
  const light = (x: number, y: number) => {
    const at = (y * width + x) * step;
    return (data[at] * 0.3 + data[at + 1] * 0.59 + data[at + 2] * 0.11) / 255;
  };
  const skin = (x: number, y: number) => {
    const at = (y * width + x) * step;
    const [r, g, b] = [data[at], data[at + 1], data[at + 2]];
    return r > 95 && r > g && g >= b - 12 && r - b > 14 && r - g < 95 ? 1 : 0;
  };
  let best = { x: 0.5, y: 0.25, score: -1 };
  for (let y = 1; y < height - 1; y += 1)
    for (let x = 1; x < width - 1; x += 1) {
      let warm = 0;
      let lines = 0;
      let seen = 0;
      for (let down = -REACH; down <= REACH; down += 1)
        for (let across = -REACH; across <= REACH; across += 1) {
          const [a, b] = [x + across, y + down];
          if (a < 1 || b < 1 || a > width - 2 || b > height - 2) continue;
          if (across * across + down * down > REACH * REACH) continue;
          seen += 1;
          warm += skin(a, b);
          lines +=
            Math.abs(light(a + 1, b) - light(a - 1, b)) +
            Math.abs(light(a, b + 1) - light(a, b - 1));
        }
      const [fromX, fromY] = [x / width - 0.5, y / height - 0.27];
      const place = Math.exp(-(fromX * fromX) / 0.09 - (fromY * fromY) / 0.05);
      const face = Math.min(warm / seen, 0.6);
      const score =
        place * (0.12 + face) * (0.15 + Math.min(lines / seen, 0.5));
      if (score > best.score) best = { x: x / width, y: y / height, score };
    }
  return { x: Math.round(best.x * 100), y: Math.round(best.y * 100) };
}

export async function coverFocus(image: Sharp): Promise<Focus> {
  const { data, info } = await image
    .clone()
    .resize(WIDE)
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  return focusOf(data, info.width, info.height, 3);
}

export function shownFocus(image: HTMLImageElement): Focus | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = WIDE;
  canvas.height = Math.round((WIDE * image.naturalHeight) / image.naturalWidth);
  const draw = canvas.getContext("2d");
  if (!draw || !canvas.height) return;
  try {
    draw.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = draw.getImageData(0, 0, canvas.width, canvas.height);
    return focusOf(data, canvas.width, canvas.height, 4);
  } catch {
    return;
  }
}
