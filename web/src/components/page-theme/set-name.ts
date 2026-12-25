// letter widths of Viaoda Libre, in hundredths of its size
const WIDE =
  "A63B61C68D70E59F52G71H75I30J33K64L46M85N70O74P57Q74R66S54T53U71V59W92X60Y56Z53a47b50c43d50e45f24g46h50i23j21k43l20m79n51o48p51q50r31s37t26u48v38w61x37y37z35";
const LETTERS = new Map(
  [...WIDE.matchAll(/([A-Za-z])(\d+)/g)].map(([, letter, wide]) => [
    letter,
    Number(wide) / 100,
  ]),
);

const SIGN = /\p{Extended_Pictographic}/u;
export const SIGNS = /(\p{Extended_Pictographic}\uFE0F?)/u;

const wideOf = (line: string) =>
  [...line].reduce(
    (sum, one) =>
      sum +
      (LETTERS.get(one) ??
        (one === " "
          ? GAP
          : /[.,'’:!()|-]/.test(one)
            ? 0.26
            : one > "\u2e00"
              ? SIGN.test(one)
                ? 0.66
                : 1.02
              : 0.55)),
    0,
  );

const GAP = 0.22;

const APART =
  /\s+(?!(?:[-–—|:·•~/]|\p{Extended_Pictographic}\uFE0F?)+(?:\s|$))/u;

const LEFT_OVER = /\s+[-–—|·•~/]+$/u;

type SetName = { lines: string[]; long: number };

// in shares of the scene's height
const ACROSS = 0.66;
const DOWN = 0.29;
const WORTH = 1.5;
const MOST = 3;

const sizeOf = (lines: string[]) =>
  Math.min(ACROSS / Math.max(...lines.map(wideOf)), DOWN / lines.length);

// a name stays on one line unless breaking it lets the letters be half as large again
export function setName(name: string): SetName {
  const words = name.trim().split(APART);
  let best = [words.join(" ")];
  for (let many = 2; many <= Math.min(MOST, words.length); many += 1) {
    const lines = split(words, many);
    if (sizeOf(lines) > sizeOf(best) * WORTH) best = lines;
  }
  const lines = best.map((line, at) =>
    at < best.length - 1 ? line.replace(LEFT_OVER, "") : line,
  );
  return { lines, long: Math.max(...lines.map(wideOf)) };
}

function split(words: string[], many: number): string[] {
  if (many === 1) return [words.join(" ")];
  let best: string[] = [];
  let least = Number.POSITIVE_INFINITY;
  for (let at = 1; at <= words.length - many + 1; at += 1) {
    const first = words.slice(0, at).join(" ");
    const lines = [first, ...split(words.slice(at), many - 1)];
    const long = Math.max(...lines.map(wideOf));
    if (long < least) {
      least = long;
      best = lines;
    }
  }
  return best;
}
