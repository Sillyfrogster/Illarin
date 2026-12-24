import { still } from "./still";

const SWING = [0, -18, 14, -10, 6, -3, 0];

export function ring(bell: Element | null | undefined, delay = 0) {
  if (!bell || still()) return;
  bell.animate(
    SWING.map((turn) => ({ rotate: `${turn}deg`, transformOrigin: "50% 12%" })),
    { delay, duration: 640, easing: "ease-in-out" },
  );
}
