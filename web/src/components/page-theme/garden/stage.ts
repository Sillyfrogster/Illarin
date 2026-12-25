import type { Dye } from "@/lib/dyes";
import type { Easel } from "./easel";
import { nextFrame, Pace } from "./pace";
import { asPicture, type Paint, type Standing } from "./paint";
import { fetchPictures, pictures } from "./pictures";
import { type Listed, PLANTS, type Stages } from "./plants";
import { gustAfter, type Leaning, Wind } from "./wind";

export type Planted = { plant: string; dye: Dye };

// in the page's pixels, from the bottom left of the canvas
export type Stand = Planted &
  Omit<Standing, "bend" | "shown" | "unit"> & {
    size: number;
    late?: number;
  };

type Range = [number, number];

export type Strewn = Pick<Standing, "dusk" | "soil" | "x" | "y"> & {
  across: number;
  up: number;
  seed: number;
  rows: {
    many: number;
    of: Planted[];
    size: Range;
    dim: Range;
    sunk: Range;
    haze?: number;
    soft?: number;
    turn?: number;
  }[];
};

export type Scene = {
  wide: number;
  high: number;
  density: number;
  unit: number;
  leaf: string;
  plants: Stand[];
  far?: Strewn;
  floor?: Strewn;
  breeze: boolean;
  moves: boolean;
};

export type Grows = "wait" | "grow" | "there";
export type Told = "ready" | "growing" | "grown" | "failed";

type Growing = Stand &
  Leaning & {
    id: string;
    key: string;
    kind: Listed;
    since: number;
  };

const LONG_AGO = Number.NEGATIVE_INFINITY;
const NOT_YET = Number.POSITIVE_INFINITY;
const PIXELS = { big: 170, small: 100 };
const MOST_PIXELS = 4.2e6;
const GROWS_MS = 1700;
const SETTLES_MS = 280;

const smooth = (part: number) => {
  const at = Math.min(1, Math.max(0, part));
  return at * at * (3 - 2 * at);
};

function dice(seed: number) {
  let at = seed;
  return () => {
    at = (at + 0x6d2b79f5) | 0;
    let one = Math.imul(at ^ (at >>> 15), 1 | at);
    one = (one + Math.imul(one ^ (one >>> 7), 61 | one)) ^ one;
    return ((one ^ (one >>> 14)) >>> 0) / 4294967296;
  };
}

type Laid = {
  scene: Scene;
  density: number;
  plants: Growing[];
  bands: { of: Strewn; key: string }[];
  needs: Set<string>;
  growth: string[];
};

// 0 draws everything, 1 fewer pixels, 2 no breeze either, and 3 nothing that moves
let lighter = 0;
const beds = new Set<Stage>();

function lighten() {
  lighter += 1;
  Pace.ease();
  for (const bed of beds) bed.lighten();
}

export class Stage {
  #paint?: Paint;
  #laid?: Laid;
  #turn = 0;
  #shown = 0;
  #grown = false;
  #frame = 0;
  #seen = true;
  #over = false;
  #breeze?: ReturnType<typeof setTimeout>;
  #pace = new Pace();
  #wind = new Wind();
  #started: Promise<void>;

  constructor(
    private easel: Easel,
    private scene: Scene,
    private grows: Grows,
    readonly tell: (told: Told) => void,
  ) {
    beds.add(this);
    this.#started = this.#start();
  }

  async #start() {
    try {
      const paint = await this.easel.paint;
      if (this.#over) return this.easel.leave(paint, this);
      this.#paint = paint;
      if (paint.slow || paint.narrow) lighter = 3;
      await this.#load();
    } catch (error) {
      if (this.#over) return;
      console.warn("The garden couldn't be drawn.", error);
      this.tell("failed");
    }
  }

  again() {
    this.#load().catch(() => this.tell("failed"));
  }

  set(scene: Scene) {
    this.scene = scene;
    this.again();
  }

  lighten() {
    if (!this.scene.moves) return;
    if (lighter > 2)
      for (const one of this.#laid?.plants ?? []) one.since = LONG_AGO;
    this.again();
  }

  grow(grows: Grows) {
    this.grows = grows;
    this.#begin();
  }

  see(seen: boolean) {
    this.#seen = seen;
    if (!seen && this.#shown && !this.#grown) {
      for (const one of this.#laid?.plants ?? []) one.since = LONG_AGO;
      this.#finish();
    }
    this.#wake();
    this.#blow();
  }

  point(to?: [x: number, y: number]) {
    if (!this.#sways) return;
    this.#wind.point(to);
    this.#wake();
  }

  async picture(scene: Scene): Promise<Blob> {
    await this.#started;
    this.scene = scene;
    this.#seen = false;
    this.#shown = 1;
    await this.#load();
    const paint = this.#paint;
    if (!paint) throw new Error("There is nothing to draw with.");
    this.#draw(performance.now());
    const made = asPicture(paint.canvas);
    paint.need(this);
    return made;
  }

  end() {
    this.#over = true;
    this.#turn += 1;
    beds.delete(this);
    clearTimeout(this.#breeze);
    if (this.#paint) this.easel.leave(this.#paint, this);
    this.#paint = undefined;
  }

  get #sways() {
    return this.#grown && this.scene.breeze && lighter < 2;
  }

  async #load() {
    const { scene } = this;
    const paint = this.#paint;
    if (!paint) return;
    this.#turn += 1;
    const turn = this.#turn;
    const { high, leaf, unit, wide } = scene;
    const density =
      Math.min(
        scene.density,
        Math.max(0.75, Math.sqrt(MOST_PIXELS / (wide * high))),
      ) *
      0.75 ** Math.min(lighter, 2);
    const size =
      paint.narrow || unit * density < PIXELS.small * 0.92 ? "small" : "big";
    const own = PIXELS[size];
    const scale = Math.min(1, Math.ceil(((unit * density) / own) * 8) / 8);
    const keyOf = ({ dye, plant }: Planted) =>
      [plant, dye, leaf, own * scale].join(" ");

    const moves = scene.moves && lighter < 3;
    const plants = this.#placed(scene, keyOf, moves);
    const growing = plants.filter(
      ({ kind, since }) => kind.grow && moves && since !== LONG_AGO,
    );
    const bands = [scene.far, scene.floor].flatMap((of) => {
      if (!of) return [];
      const all = of.rows.flatMap((row) => row.of.map(keyOf));
      return {
        key: [of.seed, unit * density, ...new Set(all)].join(" "),
        of,
      };
    });
    const strewn = bands
      .filter(({ key }) => !paint.has(key))
      .flatMap(({ of }) => of.rows.flatMap((row) => row.of));
    const files = new Map<string, { name: string; dye?: Dye; room?: number }>();
    for (const one of [...plants, ...strewn]) {
      const name = PLANTS[one.plant]?.still?.[size];
      if (name) files.set(keyOf(one), { dye: one.dye, name, room: own });
    }
    for (const { dye, key, kind } of growing) {
      const { moves: name, [size]: strip } = kind.grow as Stages;
      files.set(name, { name });
      files.set(`${key} grows`, { dye, name: strip });
    }
    const growth = growing.flatMap(({ key, kind }) => [
      `${key} grows`,
      kind.grow?.moves ?? "",
    ]);
    const needs = new Set(
      [...plants, ...bands].map(({ key }) => key).concat(growth),
    );
    const all = [...files.keys(), ...needs, ...(this.#laid?.needs ?? [])];
    paint.need(this, new Set(all));
    const missing = () => [...files].filter(([key]) => !paint.has(key));
    await fetchPictures(missing().map(([, { name }]) => name));
    await paint.inTurn(async () => {
      if (turn !== this.#turn) return;
      const left = missing();
      let at = 0;
      for await (const from of pictures(left.map(([, { name }]) => name))) {
        const [key, { dye, room }] = left[at];
        at += 1;
        if (turn === this.#turn && !paint.lost) {
          if (dye) paint.dye(key, from, leaf, dye, { room, scale });
          else paint.hold(key, from);
        }
        from.close();
        if (turn !== this.#turn) return;
      }
      for (const { key, of } of bands)
        if (!paint.has(key)) this.#strew(paint, key, of, keyOf);
    });
    if (turn !== this.#turn) return;
    paint.need(this, needs);

    const first = !this.#laid;
    this.#laid = { bands, density, growth, needs, plants, scene };
    if (first) this.tell("ready");
    this.#begin();
    if (!this.#shown) return;
    this.#draw(performance.now());
    this.#wake();
  }

  #placed(
    scene: Scene,
    keyOf: (one: Planted) => string,
    moves: boolean,
  ): Growing[] {
    const before = new Map(this.#laid?.plants.map((one) => [one.id, one]));
    const now = performance.now();
    const seen = new Map<string, number>();
    const waits = this.grows === "there" ? LONG_AGO : NOT_YET;
    return scene.plants.flatMap((one, at) => {
      const kind = PLANTS[one.plant];
      if (!kind) return [];
      const count = seen.get(one.plant) ?? 0;
      seen.set(one.plant, count + 1);
      const id = `${one.plant} ${count}`;
      const same = before.get(id);
      const roll = dice(at * 71 + 5);
      const tall = kind.h * one.size;
      const up = tall * scene.unit * 0.72;
      const { turn = 0 } = one;
      return {
        ...one,
        at: same?.at ?? 0,
        by: same?.by ?? 0,
        give: 0.75 + roll() * 0.5,
        head: one.y + up * Math.cos(turn),
        id,
        key: keyOf(one),
        kind,
        over: one.x + up * Math.sin(turn),
        pace: (8.6 + roll()) / Math.sqrt(tall / 4),
        since: this.#shown
          ? (same?.since ?? (moves ? now + 60 + (one.late ?? 0) : LONG_AGO))
          : waits,
      };
    });
  }

  #strew(
    paint: Paint,
    key: string,
    { across, rows, seed, up }: Strewn,
    keyOf: (one: Planted) => string,
  ) {
    const unit = Math.min(this.scene.unit * this.scene.density, 110);
    const wide = Math.round(across * unit);
    const roll = dice(seed);
    const from = ([least, most]: Range) => least + roll() * (most - least);
    paint.keep(key, wide, Math.round(up * unit), () => {
      for (const { dim, haze, many, of, size, soft, sunk, turn = 0 } of rows)
        Array.from({ length: many }, (_, at) => ({
          one: of[at % of.length],
          place: roll(),
        }))
          .sort((a, b) => a.place - b.place)
          .forEach(({ one }, at) => {
            const kind = PLANTS[one.plant];
            if (!kind) return;
            const large = from(size);
            const x = ((at + roll() * 0.7 - 0.35) / many) * wide;
            const stands = {
              dim: from(dim),
              flip: roll() < 0.5,
              haze,
              soft,
              turn: ((roll() * 2 - 1) * turn * Math.PI) / 180,
              unit: unit * large,
              y: -from(sunk) * kind.h * large * unit,
            };
            for (const away of [-wide, 0, wide])
              paint.still(keyOf(one), kind, { ...stands, x: x + away });
          });
    });
  }

  #begin() {
    const laid = this.#laid;
    if (!laid || this.#shown || this.grows === "wait") return;
    const now = performance.now();
    this.#shown = now;
    const grows = this.grows === "grow" && laid.scene.moves && lighter < 3;
    for (const one of laid.plants)
      one.since = grows ? now + (one.late ?? 0) : LONG_AGO;
    if (grows) this.tell("growing");
    else this.#draw(now);
    this.#wake();
  }

  #blow() {
    clearTimeout(this.#breeze);
    if (!this.#seen || !this.#sways) return;
    const gust = gustAfter(performance.now());
    this.#breeze = setTimeout(() => {
      this.#wind.blow(gust);
      this.#wake();
    }, gust.since - performance.now());
  }

  #wake() {
    if (this.#frame || !this.#laid || !this.#shown || !this.#seen) return;
    this.#wind.start();
    this.#frame = nextFrame(this.#step);
  }

  #step = (now: number) => {
    this.#frame = 0;
    const paint = this.#paint;
    if (!paint || !this.#seen) return;
    const gentle = this.#grown && this.#wind.gentle;
    if (this.#pace.due(now, paint.gl, gentle)) {
      const moves = this.#move(now);
      this.#draw(now);
      if (!moves) {
        this.#blow();
        return;
      }
      this.#pace.drawn(paint.gl);
    } else if (Pace.struggles) lighten();
    this.#frame = nextFrame(this.#step);
  };

  #finish() {
    this.#grown = true;
    this.tell("grown");
    this.#settle();
  }

  #settle() {
    const laid = this.#laid;
    if (!laid?.growth.length) return;
    for (const key of laid.growth) laid.needs.delete(key);
    laid.growth = [];
    this.#paint?.need(this, laid.needs);
  }

  #move(now: number): boolean {
    const { plants, scene } = this.#laid as Laid;
    const grows = plants.some((one) => now - one.since < GROWS_MS + SETTLES_MS);
    if (!grows) this.#settle();
    if (!grows && !this.#grown) {
      this.#finish();
      if (this.#sways) this.#wind.blow({ from: 1, since: now + 200 });
    }
    if (!this.#sways) {
      for (const one of plants) one.at = 0;
      return grows;
    }
    return this.#wind.move(plants, now, scene.wide) || grows;
  }

  #draw(now: number) {
    const paint = this.#paint;
    if (!paint || !this.#laid || paint.lost) return;
    const { bands, density: px, plants, scene } = this.#laid;
    const { floor, high, unit, wide } = scene;
    paint.size(Math.round(wide * px), Math.round(high * px));
    paint.clear();
    const lay = (floors: boolean) => {
      for (const { key, of } of bands) {
        if ((of === floor) !== floors) continue;
        paint.band(key, {
          dusk: of.dusk && [of.dusk[0] * px, of.dusk[1] * px],
          shown: this.grows === "there" ? 1 : smooth((now - this.#shown) / 900),
          soil: of.soil && [of.soil[0] * px, of.soil[1] * px],
          unit: of.across * unit * px,
          x: of.x * px,
          y: of.y * px,
        });
      }
    };
    lay(false);
    for (const one of plants) this.#show(paint, one, unit, px, now);
    lay(true);
    this.easel.show(paint);
  }

  #show(paint: Paint, one: Growing, unit: number, px: number, now: number) {
    const {
      at: bend,
      dim,
      dusk,
      flip,
      haze,
      key,
      kind,
      size,
      soft,
      soil,
      turn = 0,
    } = one;
    const at: Standing = {
      bend,
      dim,
      dusk,
      flip,
      haze,
      soft,
      soil: soil && [soil[0] * px, soil[1] * px],
      turn,
      unit: unit * size * px,
      x: one.x * px,
      y: one.y * px,
    };
    const age = now - one.since;
    if (age >= GROWS_MS + SETTLES_MS) return paint.still(key, kind, at);
    if (age <= 0) return;
    const part = 1 - (1 - Math.min(1, age / GROWS_MS)) ** 2.3;
    const stages = kind.grow;
    if (!stages)
      return paint.still(key, kind, {
        ...at,
        shown: smooth(part * 2.4),
        unit: at.unit * (0.62 + 0.38 * part),
      });
    const first = Math.min(stages.from, 0.5);
    const under = first / (1 - first);
    const grown = part * (1 + under) - under;
    const sunk = Math.min(0, grown / under) * stages.from * kind.h * at.unit;
    paint.growing(`${key} grows`, kind, stages, Math.max(0, grown), {
      ...at,
      x: at.x + sunk * Math.sin(turn),
      y: at.y + sunk * Math.cos(turn),
    });
    if (age > GROWS_MS)
      paint.still(key, kind, {
        ...at,
        shown: smooth((age - GROWS_MS) / SETTLES_MS),
      });
  }
}
