export const WING_SHAPE = 434 / 294;
const PULL = 20;
const DRAG = 8.4;
const TILT = 13;
// however fast the screen is, a butterfly moves at most 250 times a second
const LEAST_MS = 4;

export const within = (value: number, least: number, most: number) =>
  Math.min(Math.max(value, least), Math.max(least, most));

export type Flying = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  grow: number;
  beat: number;
  stir: number;
  fold: number;
};

// where one wing sits: speed and stir make it beat, and fold holds it shut
export function wingBody(
  at: Flying,
  side: number,
  wide: number,
  shape = WING_SHAPE,
) {
  const push = Math.max(at.stir, Math.min(1, Math.hypot(at.vx, at.vy) / 700));
  const beat = 1 - push * 0.62 * (0.5 - 0.5 * Math.cos(at.beat));
  const open = beat * (1 - at.fold * 0.8);
  return new DOMMatrix()
    .translate(at.x, at.y)
    .rotate(within(at.vx / 90, -TILT, TILT))
    .scale(at.size * open, at.size)
    .skewY((side ? -1 : 1) * (1 - open) * 16)
    .translate(-wide / 2, -wide / shape / 2);
}

export function takeFlight(
  draw: (at: Flying, resting: boolean) => void,
  still: boolean,
) {
  const at: Flying = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 1,
    grow: 0,
    beat: 0,
    stir: 0,
    fold: 0,
  };
  const goal = { x: 0, y: 0, size: 1, stir: 0, fold: 0 };
  let frame = 0;
  let last = 0;
  let timer: ReturnType<typeof setTimeout>;

  const step = (now: number) => {
    const gap = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    at.vx += ((goal.x - at.x) * PULL - at.vx * DRAG) * gap;
    at.vy += ((goal.y - at.y) * PULL - at.vy * DRAG) * gap;
    at.x += at.vx * gap;
    at.y += at.vy * gap;
    at.grow += ((goal.size - at.size) * 16 - at.grow * 8) * gap;
    at.size += at.grow * gap;
    at.stir += (goal.stir - at.stir) * 3 * gap;
    at.fold += (goal.fold - at.fold) * 8 * gap;
    at.beat += gap * (9 + Math.hypot(at.vx, at.vy) / 110);
    const moving =
      Math.hypot(at.vx, at.vy) > 1.5 ||
      Math.hypot(goal.x - at.x, goal.y - at.y) > 0.6 ||
      Math.abs(goal.size - at.size) > 0.002 ||
      Math.abs(goal.fold - at.fold) > 0.01 ||
      goal.stir + at.stir > 0.01;
    draw(at, !moving);
    if (!moving) frame = 0;
    else
      timer = setTimeout(() => {
        frame = requestAnimationFrame(step);
      }, LEAST_MS);
  };
  const land = () => {
    Object.assign(at, {
      x: goal.x,
      y: goal.y,
      size: goal.size,
      fold: goal.fold,
    });
    draw(at, true);
  };

  return {
    at,
    goal,
    land,
    stop: () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    },
    wake: () => {
      if (frame || still) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    },
    // starts from the mark in the header, as if it had just left it
    fromHeader: (room: DOMRect, wide: number) => {
      const mark = document
        .querySelector("header a svg")
        ?.getBoundingClientRect();
      if (still || !mark || window.scrollY > 80) return;
      at.x = mark.left + mark.height / 2 - room.left;
      at.y = mark.top + mark.height / 2 - room.top;
      at.size = Math.max(0.04, mark.height / wide);
      at.vy = 420;
      draw(at, false);
    },
  };
}
