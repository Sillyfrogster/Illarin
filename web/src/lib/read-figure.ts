import "server-only";
import { readFile } from "node:fs/promises";
import type { Figure } from "./figure";

// a folder of characters cut out of their covers, each named after its work
export const FIGURES = process.env.FIGURES_DIR;

export async function readFigure(id: string): Promise<Figure | undefined> {
  if (!FIGURES) return undefined;
  try {
    const index = JSON.parse(await readFile(`${FIGURES}/index.json`, "utf8"));
    if (!index[id]?.good) return undefined;
    const { axis, box, cut, h, left, right, w, wings } = JSON.parse(
      await readFile(`${FIGURES}/${id}.json`, "utf8"),
    );
    return {
      kind: wings ? "wings" : "cut",
      art: `/figures/${id}.webp`,
      axis,
      box,
      cut,
      height: h,
      left,
      right,
      width: w,
    };
  } catch {
    return undefined;
  }
}
