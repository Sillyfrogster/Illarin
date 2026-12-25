const FRAME_MS = 1000 / 60;
const PAUSE_MS = 250;
const STRUGGLES = 14;

const ask: (step: FrameRequestCallback) => number =
  "requestAnimationFrame" in self
    ? (step) => self.requestAnimationFrame(step)
    : (step) => Number(setTimeout(() => step(performance.now()), FRAME_MS));

// beds draw in the same turns, about 60 a second however fast the screen is
let last = 0;
let taken = 0;
let turns = 0;
let waited = false;
let gaps: number[] = [];
let usual = FRAME_MS;

function isTurn(now: number) {
  if (now !== last) {
    if (now - last < PAUSE_MS && !waited) {
      gaps = [...gaps.slice(-14), now - last];
      usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
    }
    waited = false;
    last = now;
    if (now - taken >= FRAME_MS - usual * 0.6) {
      taken = now;
      turns += 1;
    }
  }
  return now === taken;
}

// a very fast screen isn't asked again until the next turn is near
export function nextFrame(step: FrameRequestCallback): number {
  const rest = last === taken ? FRAME_MS - usual * 3 : 0;
  if (rest < 5) return ask(step);
  waited = true;
  return Number(setTimeout(() => ask(step), rest));
}

export class Pace {
  static #behind = 0;
  #seen = 0;
  #drawing?: WebGLSync;

  static get struggles() {
    return Pace.#behind > STRUGGLES;
  }

  static ease() {
    Pace.#behind = 0;
  }

  // nothing new is drawn while the last drawing is still on its way to the screen
  due(now: number, gl: WebGL2RenderingContext, gentle: boolean): boolean {
    if (!isTurn(now) || (gentle && turns % 2)) return false;
    const gap = Math.min(now - this.#seen, PAUSE_MS);
    this.#seen = now;
    const drawing = this.#drawing;
    if (drawing) {
      if (gl.getSyncParameter(drawing, gl.SYNC_STATUS) !== gl.SIGNALED) {
        Pace.#behind += gap / FRAME_MS;
        return false;
      }
      gl.deleteSync(drawing);
      this.#drawing = undefined;
    }
    return true;
  }

  drawn(gl: WebGL2RenderingContext) {
    this.#drawing = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) ?? undefined;
    gl.flush();
    Pace.#behind = Math.max(0, Pace.#behind - 0.5);
  }
}
