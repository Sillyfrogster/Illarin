import { plain } from "@/lib/work-view";

type Findable = { keys: string[]; name: string; text: string };

export function found<One extends Findable>(
  entries: One[],
  query: string,
): One[] {
  const rank = (one: One) => {
    const name = one.name.toLowerCase();
    if (name.startsWith(query)) return 0;
    if (name.includes(query)) return 1;
    if (one.keys.some((key) => key.toLowerCase().includes(query))) return 2;
    return one.text.toLowerCase().includes(query) ? 3 : 4;
  };
  return entries
    .map((one) => ({ one, at: rank(one) }))
    .filter(({ at }) => at < 4)
    .sort((a, b) => a.at - b.at)
    .map(({ one }) => one);
}

export function snippet(text: string, query: string): string {
  const all = plain(text);
  const at = all.toLowerCase().indexOf(query);
  if (at < 60) return all.slice(0, 260);
  const start = all.indexOf(" ", at - 50) + 1;
  return `…${all.slice(start, start + 260)}`;
}

export function Marked({ query, text }: { query: string; text: string }) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-[3px] bg-accent-wash px-0.5 text-accent">
        {text.slice(at, at + query.length)}
      </mark>
      {text.slice(at + query.length)}
    </>
  );
}
