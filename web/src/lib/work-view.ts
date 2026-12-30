import type { ImageSetContent, WorkDetail, WorkPart } from "@/lib/api/query";
import type { Focus } from "./cover-focus";
import type { Tone } from "./dress";
import type { Dyes } from "./dyes";

type Texts = { texts: { id?: string; name?: string; text: string }[] };
type Entry = {
  id?: string;
  name?: string;
  keys: string[];
  enabled: boolean;
  constant?: boolean;
  text: string;
};
type Fragment = {
  id?: string;
  name?: string;
  enabled: boolean;
  marker?: string;
  private?: boolean;
  text: string;
};
export type Script = {
  id?: string;
  name?: string;
  enabled: boolean;
  find: string;
  flags?: string;
  replace: string;
  targets?: string[];
  affects?: string[];
};

export function element(work: WorkDetail, role: string): WorkPart | undefined {
  const part = work.parts[role];
  return part && !part.hidden && !part.isEmpty ? part : undefined;
}

export function prose(work: WorkDetail, role: string): string {
  return (
    (element(work, role)?.content as { text?: string })?.text ?? ""
  ).trim();
}

export function fill(text: string, name: string): string {
  return text
    .replace(/\{\{char\}\}|<char>/gi, name)
    .replace(/\{\{user\}\}['’]s|<user>['’]s/gi, "your")
    .replace(/\{\{user\}\}|<user>/gi, "you")
    .replace(/\r/g, "");
}

export function plain(text: string): string {
  return text
    .replace(/^\s*(#{1,6}|[-•*]|\d{1,2}[.)])\s+/gm, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// some names are a drawn face followed by the real name in brackets
export function shortName(name: string): string {
  const clean = name
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "")
    .trim();
  const first = clean.split(/[,(|[]/)[0].trim();
  return (/\p{L}{2}|^[\p{L}\p{N}]/u.test(first) && first) || clean || name;
}

export const blurbOf = (work: { blurb: string; name: string }) =>
  plain(fill(work.blurb, shortName(work.name)));

export function openings(
  work: WorkDetail,
): { at: number; id: string; text: string }[] {
  const name = shortName(work.name);
  return ((element(work, "greetings")?.content as Texts)?.texts ?? [])
    .map((one, at) => ({
      at,
      id: one.id ?? "",
      text: fill(one.text, name)
        .replace(/^\s*(\[SCENARIO\]|-{3,})\s*/i, "")
        .trim(),
    }))
    .filter((one) => one.text);
}

export type Turn = {
  at: number;
  mine: boolean;
  opens: boolean;
  text: string;
};

// cards put this line above each example chat
export const NEW_CHAT = "<START>";
export const startsChat = (text: string) =>
  text.trim().toUpperCase() === NEW_CHAT;

export function talk(work: WorkDetail): Turn[] {
  const name = shortName(work.name);
  const turns =
    (
      element(work, "example_dialogue")?.content as {
        turns?: { speaker: string | null; text: string }[];
      }
    )?.turns ?? [];
  const lines: Turn[] = [];
  let opens = false;
  for (const [at, turn] of turns.entries()) {
    const text = fill(turn.text, name).trim();
    if (startsChat(text)) opens = lines.length > 0;
    else if (text) {
      lines.push({ at, mine: /user/i.test(turn.speaker ?? ""), opens, text });
      opens = false;
    }
  }
  return lines;
}

export function entries(work: WorkDetail): Entry[] {
  return (
    (element(work, "lorebook_entries")?.content as { entries?: Entry[] })
      ?.entries ?? []
  );
}

export function fragments(work: WorkDetail): Fragment[] {
  return (
    (element(work, "prompt_fragments")?.content as { fragments?: Fragment[] })
      ?.fragments ?? []
  ).filter((one) => !one.marker);
}

export function scripts(work: WorkDetail): Script[] {
  return (
    (element(work, "regex_scripts")?.content as { scripts?: Script[] })
      ?.scripts ?? []
  );
}

export function spokenLines(work: WorkDetail): string[] {
  if (work.type !== "character") return [];
  const [first = "", ...rest] = openings(work).map((one) => one.text);
  const sources = [
    first,
    ...talk(work)
      .filter((turn) => !turn.mine)
      .map((turn) => turn.text),
    ...rest,
  ];
  const lines = new Set<string>();
  for (const line of sources.flatMap(quoted)) {
    if (line.length < 12 || line.length > 150) continue;
    if (/[.!?…]$/.test(line) && !/^\p{Ll}/u.test(line)) lines.add(line);
    if (lines.size === 14) break;
  }
  return [...lines];
}

const SHORT = 170;

// a text where nobody speaks gives its first sentence
export function firstLine(text: string): string | undefined {
  const said = quoted(text).find(
    (line) => line.length > 11 && line.length < SHORT,
  );
  if (said) return `“${said.replace(/,$/, ".")}”`;
  const begins = text
    .replace(/[*_#>`]/g, "")
    .split("\n")
    .find((line) => line.trim().length > 24);
  return begins?.trim().match(/^.{12,}?[.!?…](?=\s|$)/)?.[0] ?? begins?.trim();
}

// quotes pair up within a paragraph, so narration between two lines is never taken for speech
function quoted(text: string): string[] {
  return text.split("\n").flatMap((paragraph) => {
    const parts = paragraph.split(/["“”]/);
    if (parts.length % 2 === 0) return [];
    return parts
      .filter((_, at) => at % 2)
      .map((part) => part.replace(/\*/g, "").trim());
  });
}

export function facts(work: WorkDetail): { name: string; value: string }[] {
  const lines = fill(prose(work, "description"), shortName(work.name))
    .split("\n")
    .filter((line) => line.trim());
  const found: { name: string; value: string }[] = [];
  for (const line of lines.slice(0, 40)) {
    const match = line.match(
      /^[\s\-•*#[(]*([A-Z][A-Za-z /&]{1,20}?)[*\]]*\s*:[*\]]*\s*(.{1,90})$/,
    );
    if (!match || /name/i.test(match[1])) continue;
    const open = match[2].replace(/\*/g, "").replace(/;\s*$/, "").trim();
    const value = open.includes("(") ? open : open.replace(/[\])]+$/, "");
    if (value && !/[,:]$/.test(value)) {
      const name = match[1].trim();
      const same = found.find((one) => one.name === name);
      if (same) same.value += `, ${value}`;
      else found.push({ name, value });
    }
    if (found.length === 10) break;
  }
  return found.length > 1 ? found : [];
}

const HEADING = /[═─━]{3}|-{3}|^\s*(✏️|📍)|[╒╘]/u;

export function tidy(name: string | undefined): string {
  return (name ?? "")
    .replace(/\[[^\w\s]*\]/gu, " ")
    .replace(
      /\p{Extended_Pictographic}|\uFE0F|\u200D|[═─━╒╕╘╛›⚲☰↓🗫]|-{2,}/gu,
      " ",
    )
    .replace(/\[\s*\]/g, " ")
    .replace(/^\s*\[([^\]]+)\]\s*$/, "$1")
    .replace(/^\s*(Rule|Option)\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

type Item = {
  id: string;
  name: string;
  text: string;
  on: boolean;
  keys: string[];
  always: boolean;
};
type Group = { name: string; items: Item[] };

// unnamed entries often say their name first, as "Location: Harbor" or "name(Harbor)"
function labelled(text: string): string {
  const inside =
    text.slice(0, 300).match(/\bname\(([^()\n]{2,60})\)/i) ??
    text.match(/^[\s[]*\w+\(([^()\n]{2,60})\)/);
  if (inside) return tidy(inside[1]);
  const [first] = text.trim().split("\n");
  const said = first.match(
    /^[[\s*#-]*([\p{L}][^:.]{2,48}?)[*\s]*:[*\s]*(.*)$/u,
  );
  if (!said) return "";
  const value = said[2].replace(/[*;\s]+$/, "");
  const short = value.length > 1 && value.length < 90 && !/[.,!?]$/.test(value);
  return tidy(short ? value : said[1]);
}

type Named = {
  keys?: string[];
  name?: string;
  private?: boolean;
  text: string;
};

// creators divide long lists with an entry whose name is a ruled line, like ═══[Location]═══
export const isRuled = (one: Named) =>
  HEADING.test(one.name ?? "") &&
  (!one.text?.trim() || /[═─━]{3}|-{3}|[╒╘]/.test(one.name ?? ""));

// an unnamed entry is often wrapped in a tag that names it, like <old_town>
export function itemName(one: Named): string {
  const written = tidy(one.name);
  if (written) return written;
  const wrapper = one.text.match(/^\s*<([a-z][a-z0-9]*(?:_[a-z0-9]+)*)>/i)?.[1];
  const wrapped = wrapper
    ?.replace(/_/g, " ")
    .replace(/(^|\s)\p{Ll}/gu, (letter) => letter.toUpperCase());
  const said =
    wrapped || one.keys?.find((key) => key.trim()) || labelled(one.text);
  if (said) return said;
  if (one.private) return "Private prompt";
  const opening = one.text
    .replace(/<[^>]+>|[*#`_]|^\s*\[?\s*(\w+\()?/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return opening ? `${opening.slice(0, 44)}…` : "";
}

export function groups(list: (Entry | Fragment)[], first: string): Group[] {
  const found: Group[] = [{ name: first, items: [] }];
  list.forEach((one, at) => {
    const keys = "keys" in one ? one.keys.filter((key) => key.trim()) : [];
    const empty = !one.text?.trim();
    if (isRuled(one)) {
      const name = tidy(one.name);
      if (name) found.push({ name, items: [] });
      if (empty || !("keys" in one)) return;
    }
    const hidden = "private" in one && one.private;
    if (empty && !hidden) return;
    found[found.length - 1].items.push({
      id: one.id ?? String(at),
      name: itemName(one) || "…",
      on: one.enabled,
      keys,
      always: "constant" in one && Boolean(one.constant),
      text: hidden ? "" : one.text.replace(/\r/g, ""),
    });
  });
  return found.filter((group) => group.items.length);
}

export type Picture = {
  id: string;
  url: string;
  // a smaller copy for phones
  medium?: string;
  moving?: string;
  thumb: string;
  width: number;
  height: number;
  expression: boolean;
};

export type StageView = {
  supportedMonths?: number;
  // whether the visitor still has to say they are 18 or older
  asksAge?: boolean;
  dyes?: Dyes;
  focus?: Focus;
  id: string;
  name: string;
  type: WorkDetail["type"];
  blurb: string;
  creator: string;
  adult: boolean;
  preference: WorkDetail["nsfwPreference"];
  pictures: Picture[];
  lines: string[];
  parts: { label: string; href: string }[];
  tags: { label: string; value: string }[];
  downloads: number;
  tones: Tone[];
};

// what a page is drawn from, which is a work or the profile of its creator
export type FrameView = Omit<StageView, "type"> & {
  type: StageView["type"] | "profile";
};

function size(list: Group[]): number {
  return list.reduce((sum, group) => sum + group.items.length, 0);
}

const count = (total: number, one: string, many = `${one}s`) =>
  `${total.toLocaleString("en-US")} ${total === 1 ? one : many}`;

// a cover is often in the gallery too, so files of the same weight and size count as one picture
const sameness = (one: WorkDetail["media"][number]) =>
  `${one.bytes} ${one.width} ${one.height}`;

// an older work can have pictures and no gallery, and shows them all
function inGallery(work: WorkDetail): WorkDetail["media"] {
  const { looks, ...parts } = work.parts;
  const sets = Object.values(parts).filter((one) => one.type === "image_set");
  const covers = ((looks?.content as ImageSetContent)?.images ?? []).map(
    (one) => one.mediaId,
  );
  const media = work.media.filter(
    (one) =>
      one.role !== "notes" &&
      !covers.includes(one.id) &&
      (one.isCover || !looks || one.role !== "avatar_alt"),
  );
  if (!sets.length) return media;
  const order = sets.flatMap((one) =>
    (one.content as ImageSetContent).images.map((image) => image.mediaId),
  );
  const listed = (role: string) => role === "gallery" || role === "expression";
  const own = media.filter(
    (one) => one.isCover || !listed(one.role) || order.includes(one.id),
  );
  return own.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

function keptPictures(work: WorkDetail) {
  const coverLast = inGallery(work).sort(
    (a, b) => Number(a.isCover) - Number(b.isCover),
  );
  return new Map(coverLast.map((one) => [sameness(one), one]));
}

// the same picture can be uploaded twice, and the page keeps only one of them
export function galleryOf(
  pictures: Picture[],
  top: string | undefined,
  without: string[],
) {
  const first = pictures.find((one) => one.id === top) ?? pictures[0];
  return pictures.filter((one) => one !== first && !without.includes(one.id));
}

export function shownPicture(work: WorkDetail, id?: string) {
  const file = work.media.find((one) => one.id === id);
  return file && keptPictures(work).get(sameness(file))?.id;
}

function picturesOf(work: WorkDetail): WorkDetail["media"] {
  const kept = keptPictures(work);
  return [...kept.values()].sort(
    (a, b) => Number(b.isCover) - Number(a.isCover),
  );
}

export const wornCover = (work: WorkDetail) =>
  work.displayCover?.paused ? undefined : work.displayCover;

export const pictureOf = (one: WorkDetail["media"][number]): Picture => ({
  id: one.id,
  url: one.detailUrl,
  medium: one.mediumUrl,
  thumb: one.thumbUrl,
  width: one.width,
  height: one.height,
  expression: one.role === "expression",
});

// the display cover takes the id of the cover it stands in for
function shownPictures(work: WorkDetail): Picture[] {
  const pictures = picturesOf(work);
  const worn = wornCover(work);
  const own = pictures.find((one) => one.isCover);
  const drawn = pictures.map(pictureOf);
  if (!worn) return drawn;
  const display = {
    id: own?.id ?? "display",
    url: worn.detailUrl,
    medium: worn.mediumUrl,
    moving: worn.movingUrl,
    thumb: worn.thumbUrl,
    width: worn.width,
    height: worn.height,
    expression: false,
  };
  return [display, ...drawn.filter((one) => one.id !== own?.id)];
}

export function stageView(work: WorkDetail, tones: Tone[]): StageView {
  const pictures = shownPictures(work);
  const parts: StageView["parts"] = [];
  const add = (total: number, href: string, one: string, many?: string) => {
    if (total) parts.push({ label: count(total, one, many), href });
  };
  add(openings(work).length, "#openings", "opening");
  add(
    size(groups(entries(work), "")),
    "#lorebook",
    work.type === "lorebook" ? "entry" : "lorebook entry",
    work.type === "lorebook" ? "entries" : "lorebook entries",
  );
  add(size(groups(fragments(work), "")), "#prompts", "prompt");
  add(scripts(work).length, "#regex", "regex script");
  if (pictures.length > 1) add(pictures.length, "#pictures", "picture");
  const about = fill(work.blurb, shortName(work.name)).trim();
  return {
    id: work.id,
    name: work.name,
    type: work.type,
    creator: work.creator,
    blurb: about.length > 8 ? about : "",
    adult: work.isNsfw === true,
    preference: work.nsfwPreference,
    pictures,
    lines: spokenLines(work),
    parts,
    tags: [...new Map(work.tags.map((one) => [one.value, one])).values()].slice(
      0,
      8,
    ),
    downloads: work.downloadCount,
    tones,
  };
}
