import { flushSync } from "react-dom";
import { still } from "@/lib/still";

export type From = { x: number; y: number };

const SLOT = 16 / 10;
const LIFT = 0.955;

let latest = 0;

const root = () => document.documentElement;

function begin(kind: string, update: () => void, drawn?: () => void) {
  root().dataset.glide = kind;
  latest += 1;
  const mine = latest;
  const moving = document.startViewTransition(() => {
    flushSync(update);
    drawn?.();
  });
  const done = () => {
    if (mine === latest) delete root().dataset.glide;
  };
  moving.ready.catch(() => {});
  return moving.finished.then(done, done);
}

const jumps = () => !document.startViewTransition || still();

// "move" slides each part to its new place, "paint" spreads the new look out from a point
export function glide(
  kind: "move" | "paint" | "open",
  update: () => void,
  from?: From,
) {
  if (jumps()) {
    update();
    return;
  }
  if (from) {
    const reach = Math.hypot(
      Math.max(from.x, innerWidth - from.x),
      Math.max(from.y, innerHeight - from.y),
    );
    root().style.setProperty("--from", `${from.x}px ${from.y}px`);
    root().style.setProperty("--reach", `${reach}px`);
  }
  begin(kind, update);
}

// "wear" is "save" run backwards
export function fold(
  kind: "save" | "wear",
  update: () => void,
  slot: () => Element | null | undefined,
): Promise<void> {
  if (jumps()) {
    flushSync(update);
    return Promise.resolve();
  }
  return begin(kind, update, () => {
    const at = slot();
    at?.scrollIntoView({ block: "nearest", inline: "nearest" });
    aim(at);
  });
}

function aim(slot?: Element | null) {
  const dock = document.querySelector(".dock")?.getBoundingClientRect();
  const beside = dock && dock.left > 0;
  const top = Math.max(
    0,
    document.querySelector("header")?.getBoundingClientRect().bottom ?? 0,
  );
  const wide = beside ? dock.left : innerWidth;
  const tall = (dock && !beside ? dock.top : innerHeight) - top;
  const across = Math.min(wide, tall * SLOT);
  const left = (wide - across) / 2;
  const box = slot?.getBoundingClientRect();
  const small = box ? box.width / across : 0;
  const inset = (x: number, width: number, height: number, round: number) =>
    `inset(${top}px ${innerWidth - x - width}px ${innerHeight - top - height}px ${x}px round ${round}px)`;
  const set = (name: string, value: string) =>
    root().style.setProperty(name, value);
  set("--sheet", inset(0, wide, tall, 0));
  set("--sheet-lifted", inset(0, wide, tall, 14));
  set("--sheet-small", inset(left, across, across / SLOT, 8 / (small || 1)));
  set(
    "--lifted",
    `translate(${(wide / 2) * (1 - LIFT)}px, ${(top + tall / 2) * (1 - LIFT)}px) scale(${LIFT})`,
  );
  set(
    "--landed",
    `translate(${(box?.left ?? wide / 2) - left * small}px, ${(box?.top ?? top) - top * small}px) scale(${small})`,
  );
}
