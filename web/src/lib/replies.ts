import type { Script } from "./work-view";

export type Drawn = { id: string; name: string; html: string; rich: number };
export type Written = {
  prompts: string[];
  sample?: string;
  scripts: { id: string; name: string; script: Script }[];
};

const DRAWS = /<(div|details|table|section|span|font)\b/i;
const MOST = 12;

const LITERAL = /[\w<>:=" -]{4,}/;

// a stranger's pattern can run forever, so this only compares the words it starts with
export function mightDraw(prompts: string[], scripts: Script[]): boolean {
  const starts = scripts.filter(draws).flatMap(({ find }) => {
    const [start] = find.replace(/\\(?=[^\w\s])/g, "").match(LITERAL) ?? [];
    return start ? [start.trim().toLowerCase()] : [];
  });
  return prompts.some((prompt) =>
    prompt.split("\n").some((line) => {
      const said = line.trim().toLowerCase();
      return said.startsWith("<") || said.startsWith("[")
        ? starts.some((start) => said.includes(start))
        : starts.some((start) => said.startsWith(start));
    }),
  );
}

const draws = (one: Script) => one.enabled && DRAWS.test(one.replace);

function patternOf({ find, flags }: Script): RegExp | undefined {
  const [, body, own] = find.match(/^\/([\s\S]+)\/([a-z]*)$/) ?? [];
  try {
    return body ? new RegExp(body, own) : new RegExp(find, flags || "g");
  } catch {
    return undefined;
  }
}

const seen = (one: Script) =>
  one.enabled &&
  (!one.affects?.length ||
    one.affects.includes("display") ||
    one.affects.includes("message")) &&
  (!one.targets?.length || one.targets.includes("model_output"));

// a panel is mostly small pieces, while a rule caught by mistake is mostly writing
const WORDY = 28;

function weigh(html: string) {
  const bare = html.replace(/<style[\s\S]*?<\/style>/gi, "");
  const parts = bare.match(/<[a-z]\w*/gi) ?? [];
  const letters = bare.replace(/<[^>]+>|\s+/g, "").length;
  return { letters, parts };
}

const filled = (text: string) =>
  text
    .replace(/\{\{\/\/[\s\S]*?\}\}/g, "")
    .replace(/\{\{user\}\}/gi, "You")
    .replace(/\{\{char\}\}/gi, "Character")
    .replace(/\{\{[^{}]*\}\}/g, "");

// presets show the model how to write each panel, so those passages stand in for a real reply
export function drawReplies(
  { prompts, sample, scripts }: Written,
  found: (one: Drawn) => void,
) {
  const ready = scripts
    .filter(({ script }) => seen(script))
    .flatMap((one) => {
      const pattern = patternOf(one.script);
      return pattern ? [{ ...one, pattern }] : [];
    });
  const run = (text: string) =>
    ready.reduce(
      (now, { pattern, script }) =>
        now.replace(pattern, script.replace.replace(/\{\{match\}\}/gi, "$$&")),
      text,
    );
  if (sample?.trim())
    found({
      id: "sample",
      name: "Sample reply",
      html: run(sample),
      rich: Number.POSITIVE_INFINITY,
    });

  const shapes = new Set<string>();
  const used = new Set<string>();
  for (const prompt of prompts) {
    const text = filled(prompt);
    const spots: { id: string; name: string; from: number; to: number }[] = [];
    for (const { id, name, pattern, script } of ready) {
      if (!draws(script) || pattern.test("")) continue;
      pattern.lastIndex = 0;
      const match = pattern.exec(text);
      pattern.lastIndex = 0;
      if (!match || match[0].trim().length < 9) continue;
      if (/\S/.test(text.slice(0, match.index).split("\n").at(-1) ?? ""))
        continue;
      const from = match.index;
      spots.push({ id, name, from, to: from + match[0].length });
    }
    spots.sort((a, b) => b.to - b.from - (a.to - a.from));
    const kept: typeof spots = [];
    for (const one of spots)
      if (!kept.some((other) => other.from < one.to && one.from < other.to))
        kept.push(one);
    for (const { from, id, name, to } of kept) {
      const html = run(text.slice(from, to));
      const { letters, parts } = weigh(html);
      const shape = parts.slice(0, 30).join();
      if (used.has(id) || shapes.has(shape)) continue;
      if (letters < 6 || letters / parts.length > WORDY) continue;
      used.add(id);
      shapes.add(shape);
      found({ id, name, html, rich: parts.length });
      if (used.size === MOST) return;
    }
  }
}
