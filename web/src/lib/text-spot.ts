type Path = readonly (string | number)[];

// the part of the file that holds a text, and the way to it inside that part
export type Spot = { part: string; path: Path };

type Held = Record<string | number, unknown>;

export function textAt(content: unknown, path: Path): string {
  const found = path.reduce<unknown>(
    (held, step) => (held as Held | undefined)?.[step],
    content,
  );
  return found === undefined || found === null ? "" : String(found);
}

// a number stays a number, and one that can't be read leaves the file as it was
export function withText<Content>(
  content: Content,
  [step, ...rest]: Path,
  text: string,
): Content {
  const held = (content ?? {}) as Held;
  const before = held[step];
  let next: unknown = text;
  if (rest.length) next = withText(before, rest, text);
  else if (typeof before === "number") {
    next = Number(text);
    if (!text.trim() || Number.isNaN(next)) return content;
  }
  if (next === before) return content;
  const copy = (Array.isArray(held) ? [...held] : { ...held }) as Held;
  copy[step] = next;
  return copy as Content;
}

// drops the listed item that holds the text, such as one greeting
export function withoutItem<Content>(content: Content, path: Path): Content {
  const [list, at] = path;
  const held = content as Held;
  return {
    ...held,
    [list]: (held[list] as unknown[]).filter((_, other) => other !== at),
  } as Content;
}
