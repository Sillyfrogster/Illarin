const STEP = 1 / 120;
const REST = 0.0012;
const BEND = 0.075;
const SPEED = 560;
const WIDE = 560;
const REACH = 170;
const PUSH = 0.26;
const EVERY_MS = 22000;

type Gust = { since: number; from: 1 | -1 };

// every bed of a page feels the same breeze, so its moments come from the clock
export function gustAfter(now: number): Gust {
  let turn = Math.floor(now / EVERY_MS);
  for (;;) {
    const roll = Math.abs(Math.sin(turn * 127.1) * 43758.5453) % 1;
    const since = (turn + 0.1 + roll * 0.6) * EVERY_MS;
    if (since > now) return { from: roll < 0.7 ? 1 : -1, since };
    turn += 1;
  }
}

export type Leaning = {
  at: number;
  by: number;
  pace: number;
  give: number;
  over: number;
  head: number;
};

export class Wind {
  #gust?: Gust;
  #pointer?: { x: number; y: number; speed: number };
  #moved = 0;

  get gentle() {
    return !this.#pointer;
  }

  start() {
    this.#moved = 0;
  }

  blow(gust: Gust) {
    this.#gust = gust;
  }

  point(to?: [x: number, y: number]) {
    const before = this.#pointer;
    if (!to) {
      this.#pointer = undefined;
      return;
    }
    const [x, y] = to;
    const speed = before ? Math.tanh((x - before.x) / 14) : 0;
    this.#pointer = {
      speed: (before?.speed ?? 0) * 0.6 + speed * 0.4,
      x,
      y,
    };
  }

  move(plants: Leaning[], now: number, wide: number): boolean {
    const passed = this.#moved ? (now - this.#moved) / 1000 : 0;
    const steps = Math.min(12, Math.max(1, Math.round(passed / STEP)));
    this.#moved = now;
    let moves = false;
    for (const one of plants) {
      const wish = this.#blown(one, now, wide) + this.#pushed(one);
      for (let step = 0; step < steps; step += 1) {
        one.by +=
          ((wish - one.at) * one.pace ** 2 - one.by * one.pace * 0.42) * STEP;
        one.at += one.by * STEP;
      }
      if (Math.abs(one.at) + Math.abs(one.by) * 0.15 > REST) moves = true;
    }
    if (this.#pointer) this.#pointer.speed *= 0.9;
    const gust = this.#gust;
    if (gust && now - gust.since > ((wide + WIDE) / SPEED) * 1000)
      this.#gust = undefined;
    return moves || Boolean(this.#gust);
  }

  #blown({ give, over }: Leaning, now: number, wide: number) {
    const gust = this.#gust;
    if (!gust) return 0;
    const into = gust.from > 0 ? over : wide - over;
    const past = (((now - gust.since) / 1000) * SPEED - into) / WIDE;
    if (past <= 0 || past >= 1) return 0;
    return gust.from * BEND * give * Math.sin(past * Math.PI) ** 2;
  }

  #pushed({ head, over }: Leaning) {
    const pointer = this.#pointer;
    if (!pointer) return 0;
    const dx = over - pointer.x;
    const near = 1 - Math.hypot(dx, (head - pointer.y) * 0.8) / REACH;
    if (near <= 0) return 0;
    const side = Math.sign(dx || 1) * 0.55 + pointer.speed * 0.45;
    return side * near * near * PUSH;
  }
}
