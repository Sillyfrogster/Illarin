import type { Baked, Order } from "./bake";
import type { Canvas } from "./paint";
import type { Grows, Scene, Told } from "./stage";
import type { Answer, Asked } from "./stages";

type Hand = {
  ask: (asked: Asked, moved?: Transferable[]) => void;
  give: (canvas: HTMLCanvasElement) => Canvas;
};

let hand: Promise<Hand> | undefined;
let last = 0;
const heard = new Map<number, (answer: Answer) => void>();
const hear = (answer: Answer) => heard.get(answer.id)?.(answer);

function apart(): Promise<Worker | undefined> {
  if (!("transferControlToOffscreen" in HTMLCanvasElement.prototype))
    return Promise.resolve(undefined);
  const worker = new Worker(new URL("./stage.worker.ts", import.meta.url));
  return new Promise((done) => {
    const stop = () => {
      worker.terminate();
      done(undefined);
    };
    worker.onerror = stop;
    worker.onmessage = ({ data }) => (data.able ? done(worker) : stop());
  });
}

async function hire(): Promise<Hand> {
  const worker = await apart();
  if (worker) {
    worker.onmessage = ({ data }: MessageEvent<Answer>) => hear(data);
    return {
      ask: (asked, moved = []) => worker.postMessage(asked, moved),
      give: (canvas) => canvas.transferControlToOffscreen(),
    };
  }
  const { runStages } = await import("./stages");
  return { ask: runStages(hear), give: (canvas) => canvas };
}

const hired = () => {
  hand ??= hire();
  return hand;
};

export type Bedding = ReturnType<typeof plant>;

export function plant(
  room: HTMLElement,
  scene: Scene,
  grows: Grows,
  tell: (told: Told) => void,
) {
  last += 1;
  const id = last;
  const canvas = document.createElement("canvas");
  let gone = false;
  room.append(canvas);
  heard.set(id, ({ told }) => told && tell(told));
  const ask = (asked: Asked) =>
    hired().then((one) => {
      if (!gone) one.ask(asked);
    });
  hired().then(({ ask, give }) => {
    if (gone) return;
    const drawn = give(canvas);
    ask(
      { ask: "plant", canvas: drawn, grows, id, scene },
      drawn === canvas ? [] : [drawn as OffscreenCanvas],
    );
  });
  return {
    change: (scene: Scene) => ask({ ask: "change", id, scene }),
    grow: (grows: Grows) => ask({ ask: "grow", grows, id }),
    see: (seen: boolean) => ask({ ask: "see", id, seen }),
    point: (to?: [x: number, y: number]) => ask({ ask: "point", id, to }),
    clear: () => {
      hired().then(({ ask }) => ask({ ask: "clear", id }));
      gone = true;
      heard.delete(id);
      canvas.remove();
    },
  };
}

type Url = string | undefined;
type Kept = { made: Promise<Url>; users: number };

const KEEP_MS = 20_000;
const kept = new Map<string, Kept>();
let line: Promise<unknown> = Promise.resolve();

function draw(order: Order) {
  last += 1;
  const id = last;
  return new Promise<Baked>((done) => {
    heard.set(id, ({ baked }) => {
      heard.delete(id);
      done(baked);
    });
    hired().then(({ ask }) => ask({ ask: "bake", id, order }));
  });
}

// pictures are made one at a time, and skipped when nobody waits for them any more
function queue(key: string, order: Order): Kept {
  const one: Kept = {
    made: line.then(async () => {
      if (!one.users) {
        kept.delete(key);
        return undefined;
      }
      const blob = await draw(order);
      return blob && URL.createObjectURL(blob);
    }),
    users: 0,
  };
  line = one.made;
  kept.set(key, one);
  return one;
}

function letGo(key: string, one: Kept) {
  if (one.users || kept.get(key) !== one) return;
  kept.delete(key);
  one.made.then((url) => url && URL.revokeObjectURL(url));
}

// returns what to call once the pictures aren't needed
export function bake(orders: Order[], got: (urls: Url[]) => void) {
  let gone = false;
  const all = orders.map((order) => {
    const key = JSON.stringify(order);
    const one = kept.get(key) ?? queue(key, order);
    one.users += 1;
    return { key, one };
  });
  Promise.all(all.map(({ one }) => one.made)).then((urls) => {
    if (!gone) got(urls);
  });
  return () => {
    gone = true;
    for (const { key, one } of all) {
      one.users -= 1;
      setTimeout(letGo, KEEP_MS, key, one);
    }
  };
}
