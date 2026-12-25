import type { Dye } from "@/lib/dyes";
import { blank, type Easel, easel } from "./easel";
import { asPicture, type Owner, type Paint } from "./paint";
import { picture } from "./pictures";
import { PLANTS } from "./plants";
import { type Scene, Stage } from "./stage";

type Plain = { plant: string; dye: Dye; leaf: string; unit: number };

export type Order =
  | { as: "scene"; scene: Scene }
  | ({ as: "strip"; frames: number } & Plain)
  | ({ as: "tile"; lies?: boolean } & Plain);

export type Baked = Blob | undefined;

// strict privacy settings make a browser give back other colors than were drawn
function shows(): boolean {
  const canvas = blank();
  const flat = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (!flat) return false;
  flat.fillStyle = "#285a8c";
  flat.fillRect(0, 0, 4, 4);
  const { data } = flat.getImageData(0, 0, 4, 4);
  return [40, 90, 140].every((one, at) => Math.abs(data[at + 4] - one) < 12);
}

let bench: { easel: Easel; stage: Stage } | undefined;
let able: boolean | undefined;

const nothing: Scene = {
  breeze: false,
  density: 1,
  high: 4,
  leaf: "#000000",
  moves: false,
  plants: [],
  unit: 100,
  wide: 4,
};

function newBench() {
  const by = easel();
  return { easel: by, stage: new Stage(by, nothing, "there", () => {}) };
}

// only one can be made at a time, because they share a canvas
export async function bake(order: Order): Promise<Baked> {
  able ??= shows();
  if (!able) return undefined;
  bench ??= newBench();
  try {
    if (order.as === "scene") return await bench.stage.picture(order.scene);
    return await plain(await bench.easel.paint, order);
  } catch (error) {
    console.warn("A picture of the garden couldn't be made.", error);
    return undefined;
  }
}

async function plain(
  paint: Paint,
  order: Exclude<Order, { as: "scene" }>,
): Promise<Baked> {
  const { dye, leaf, plant, unit } = order;
  const kind = PLANTS[plant];
  const from = order.as === "strip" ? kind?.open : kind?.still;
  if (!kind || !from) return undefined;
  const steps = order.as === "strip" ? kind.open : undefined;
  const [sheet, moves] = await Promise.all([
    picture(unit > 70 && !paint.narrow ? from.big : from.small),
    steps && picture(steps.moves),
  ]);
  const who: Owner = {};
  const key = JSON.stringify(order);
  paint.need(who, new Set([key, steps?.moves ?? ""]));
  paint.dye(key, sheet, leaf, dye);
  sheet.close();
  const wide = Math.round(kind.w * unit);
  const high = Math.round(kind.h * unit);
  if (order.as === "tile") {
    const [across, up] = order.lies ? [high, wide] : [wide, high];
    paint.size(across, up);
    paint.clear();
    const root = kind.root * wide;
    paint.plain(key, kind, {
      turn: order.lies ? -Math.PI / 2 : 0,
      unit,
      x: order.lies ? high : root,
      y: order.lies ? root : 0,
    });
  } else if (steps && moves) {
    paint.hold(steps.moves, moves);
    moves.close();
    paint.size(wide * order.frames, high);
    paint.clear();
    for (let at = 0; at < order.frames; at += 1)
      paint.growing(key, kind, steps, at / (order.frames - 1), {
        unit,
        x: (at + kind.root) * wide,
        y: 0,
      });
  }
  const made = asPicture(paint.canvas);
  paint.need(who);
  return made;
}
