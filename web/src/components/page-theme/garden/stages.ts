import { type Baked, bake, type Order } from "./bake";
import { easel } from "./easel";
import type { Canvas } from "./paint";
import { type Grows, type Scene, Stage, type Told } from "./stage";

export type Asked = { id: number } & (
  | { ask: "plant"; canvas: Canvas; grows: Grows; scene: Scene }
  | { ask: "change"; scene: Scene }
  | { ask: "grow"; grows: Grows }
  | { ask: "see"; seen: boolean }
  | { ask: "point"; to?: [x: number, y: number] }
  | { ask: "clear" }
  | { ask: "bake"; order: Order }
);

export type Answer = { id: number; told?: Told; baked?: Baked };

export function runStages(answer: (one: Answer) => void) {
  const stages = new Map<number, Stage>();
  return (one: Asked) => {
    const { id } = one;
    const stage = stages.get(id);
    if (one.ask === "plant")
      stages.set(
        id,
        new Stage(easel(one.canvas), one.scene, one.grows, (told) =>
          answer({ id, told }),
        ),
      );
    else if (one.ask === "bake")
      bake(one.order).then((baked) => answer({ baked, id }));
    else if (one.ask === "change") stage?.set(one.scene);
    else if (one.ask === "grow") stage?.grow(one.grows);
    else if (one.ask === "see") stage?.see(one.seen);
    else if (one.ask === "point") stage?.point(one.to);
    else {
      stage?.end();
      stages.delete(id);
    }
  };
}
