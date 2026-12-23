import { flushSync } from "react-dom";

export type From = { x: number; y: number };

let latest = 0;

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// "move" slides each part to its new place, "paint" spreads the new look out from a point
export function glide(
  kind: "move" | "paint" | "open",
  update: () => void,
  from?: From,
) {
  if (!document.startViewTransition || still()) {
    update();
    return;
  }
  const root = document.documentElement;
  if (from) {
    const reach = Math.hypot(
      Math.max(from.x, innerWidth - from.x),
      Math.max(from.y, innerHeight - from.y),
    );
    root.style.setProperty("--from", `${from.x}px ${from.y}px`);
    root.style.setProperty("--reach", `${reach}px`);
  }
  root.dataset.glide = kind;
  latest += 1;
  const mine = latest;
  const moving = document.startViewTransition(() => flushSync(update));
  const done = () => {
    if (mine === latest) delete root.dataset.glide;
  };
  moving.ready.catch(() => {});
  moving.finished.then(done, done);
}
