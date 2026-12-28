import type {
  ColorSetContent,
  StylesheetSetContent,
  ThemePhoto,
  TypedValue,
  WorkDetail,
} from "@/lib/api/query";
import { APPS } from "./apps";
import { fileWeight } from "./file-weight";
import {
  addedTopics,
  captionsOf,
  type LoreEntry,
  NOTES_SPOT,
  notesOf,
  type PageView,
  premiseOf,
  type Topic,
} from "./page-view";
import { themeColorName } from "./theme-colors";
import { element, shortName } from "./work-view";

export type Palette = {
  name: string;
  colors: { name: string; value: string }[];
};
export type ThemeView = PageView & {
  app: string;
  light: boolean;
  palettes: Palette[];
  details: { name: string; value: string }[];
  topics: Topic[];
};

export const shotPart = ({ device, mode, screen }: ThemePhoto) =>
  `shot-${screen}-${device}-${mode}`;

type Setting = { name: string; value?: TypedValue };

const ORDER = [
  "background",
  "text",
  "primary",
  "secondary",
  "speech",
  "thoughts",
  "chat_tint_color",
  "bot_mes_blur_tint_color",
  "user_mes_blur_tint_color",
  "main_text_color",
  "quote_text_color",
  "italics_text_color",
];
const placeOf = (name: string) => {
  const at = ORDER.indexOf(name);
  return at < 0 ? ORDER.length : at;
};

export const AVATARS = ["Round", "Rectangular", "Square", "Rounded"];
export const CHATS = ["Flat", "Bubbles", "Document"];

const EMBEDDED = /data:([\w/+.-]+)([;,][^)"'\s]*(?:'[^)"']*'[^)"'\s]*)*)/g;

// the server keeps a font or picture beside the stylesheet, and its address says how long the text was
const KEPT =
  /\/media\/files\/[0-9a-f-]{36}#(\d+)-data:([\w/+.-]+)[^,\s"')]*;base64,/g;

const lengthOf = (css: string) =>
  [...css.matchAll(KEPT)].reduce(
    (sum, [address, length]) => sum + Number(length) - address.length,
    css.length,
  );

// a stylesheet can carry whole fonts and pictures as text, which nobody can read
function shortened(css: string): string {
  return css
    .replace(EMBEDDED, (whole, kind: string) =>
      whole.length < 200 ? whole : `data:${kind} (${fileWeight(whole.length)})`,
    )
    .replace(
      KEPT,
      (_, length: string, kind: string) =>
        `data:${kind} (${fileWeight(Number(length))})`,
    );
}

function hex(value: string): string {
  const [r, g, b, a = 1] = (
    value.match(/^rgba?\(([^)]+)\)$/)?.[1].split(/[\s,/]+/) ?? []
  ).map(Number);
  if ([r, g, b, a].some((one) => one === undefined || Number.isNaN(one)))
    return value.toLowerCase();
  const pair = (one: number) => Math.round(one).toString(16).padStart(2, "0");
  return `#${pair(r)}${pair(g)}${pair(b)}${a < 1 ? pair(a * 255) : ""}`;
}

const sameColors = (a: Palette, b: Palette) =>
  a.colors.every((one, at) => one.value === b.colors[at]?.value);

const spaced = (name: string) => {
  const words = name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").toLowerCase();
  return `${words[0]?.toUpperCase() ?? ""}${words.slice(1)}`;
};

const percent = (value: number) => `${Math.round(value * 100)}%`;

function settingsOf(work: WorkDetail): Map<string, TypedValue> {
  const content = element(work, "theme_controls")?.content as
    | { settings?: Setting[] }
    | undefined;
  return new Map(
    (content?.settings ?? []).flatMap((one) =>
      one.value ? [[one.name, one.value] as const] : [],
    ),
  );
}

function detailsOf(
  settings: Map<string, TypedValue>,
  css: string,
  assets: StylesheetSetContent["assets"],
): ThemeView["details"] {
  const carried = [
    ...assets.map((one) => one.mediaType ?? ""),
    ...[...css.matchAll(EMBEDDED)].map(([, kind]) => kind),
  ];
  const count = (kind: RegExp) =>
    carried.filter((one) => kind.test(one)).length;
  const number = (name: string) => settings.get(name)?.number ?? undefined;
  const scale = (name: string) => {
    const value = number(name);
    return value && value !== 1 ? percent(value) : "";
  };
  const width = number("chat_width");
  const animated = new Set(
    [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(([, name]) => name),
  ).size;
  return [
    { name: "Fonts included", value: count(/font/) },
    { name: "Pictures included", value: count(/^image/) },
    { name: animated > 1 ? "Animations" : "Animation", value: animated },
    { name: "Text size", value: scale("fontScale") || scale("font_scale") },
    { name: "Interface size", value: scale("uiScale") },
    { name: "Chat style", value: CHATS[number("chat_display") ?? -1] },
    { name: "Avatars", value: AVATARS[number("avatar_style") ?? -1] },
    { name: "Chat width", value: width ? `${width}%` : "" },
    {
      name: "Colors",
      value: settings.get("characterAware")?.boolean
        ? "Follow the character"
        : "",
    },
  ].flatMap(({ name, value }) => (value ? [{ name, value: `${value}` }] : []));
}

function sheetsOf(content?: StylesheetSetContent): LoreEntry[] {
  const all = [
    {
      id: "main",
      name: "Main stylesheet",
      css: content?.global,
      enabled: true,
    },
    ...(content?.stylesheets ?? []).map((one, at) => ({
      ...one,
      id: one.id ?? `sheet-${at}`,
      name: spaced(one.name) || `Stylesheet ${at + 1}`,
    })),
  ];
  return all.flatMap(({ css, enabled, id, name }) => {
    if (!css?.trim()) return [];
    const text = shortened(css);
    return [
      {
        id,
        name,
        text,
        chapter: "",
        keys: [],
        on: enabled,
        always: false,
        tokens: 0,
        gist: fileWeight(lengthOf(css)),
        note: text === css ? undefined : "shortened",
      },
    ];
  });
}

export function themeView(work: WorkDetail): ThemeView {
  const name = shortName(work.name);
  const settings = settingsOf(work);
  const colors = element(work, "theme_tokens")?.content as
    | ColorSetContent
    | undefined;
  const styles = element(work, "stylesheets")?.content as
    | StylesheetSetContent
    | undefined;
  const notes = notesOf(work, name);
  const css = [
    styles?.global ?? "",
    ...(styles?.stylesheets ?? []).map((one) => one.css),
  ].join("\n");
  const written: Palette[] = (colors?.modes ?? []).flatMap((mode) =>
    mode.colors.length
      ? [
          {
            name: mode.name ? spaced(mode.name) : "",
            colors: [...mode.colors]
              .sort((a, b) => placeOf(a.name) - placeOf(b.name))
              .map((one) => ({
                name: themeColorName(one.name),
                value: hex(one.value),
              })),
          },
        ]
      : [],
  );
  const palettes = written.filter(
    (one, at) => !written.slice(0, at).some((other) => sameColors(one, other)),
  );
  const tavern = colors?.modes.some((mode) =>
    mode.colors.some((one) => one.name === "main_text_color"),
  );
  return {
    short: name,
    called: { one: "stylesheet", many: "stylesheets" },
    premise: premiseOf(work, name),
    lines: [],
    lore: sheetsOf(styles),
    captions: captionsOf(work),
    notes,
    app: tavern ? APPS.sillytavern : APPS.lumiverse,
    light: settings.get("mode")?.text === "light",
    palettes,
    details: detailsOf(settings, css, styles?.assets ?? []),
    topics: [
      ...(notes ? [{ title: "", text: notes, spot: NOTES_SPOT }] : []),
      ...addedTopics(work, name),
    ],
  };
}
