import type { ExtensionDependency, WorkDetail } from "@/lib/api/query";
import type {
  FieldListContent,
  LinkListContent,
  TextSetContent,
} from "@/lib/api/shapes/block";
import { permissionChoices, permissionRisks } from "./extension-permissions";
import {
  type Choice,
  captionsOf,
  type PageView,
  plain,
  premiseOf,
  type Topic,
} from "./page-view";
import type { Spot } from "./text-spot";
import { element, shortName } from "./work-view";

export type Feature = { name: string; text: string };
export type Told = { features: Feature[]; before: string; after: string };
export type Place = { kind: PlaceKind; names: string[] };
export type ExtensionView = PageView & {
  app: string;
  intro: string;
  spots: { intro?: Spot; told?: Spot };
  told: Told;
  heading: string;
  readme: Topic[];
  places: Place[];
  adds: { name: string; values: string[] }[];
  permissions: Choice[];
  risks: string[];
  repository?: string;
  homepage?: string;
  needs: ExtensionDependency[];
  lowest: string;
};

const PLACES = {
  "Drawer tab": "drawer",
  "Input bar action": "extras",
  "Float widget": "widget",
  "Dock panel": "dock",
  "App mount": "layer",
  "Settings tab": "settings",
  "Character editor tab": "character",
  "Connection editor tab": "connection",
  "Preset editor tab": "preset",
  "Preset editor toolbar item": "toolbar",
} as const;
export type PlaceKind = (typeof PLACES)[keyof typeof PLACES];

const values = (work: WorkDetail, role: string) =>
  (element(work, role)?.content as FieldListContent | undefined)?.fields ?? [];

function placesOf(work: WorkDetail): Place[] {
  const found = new Map<PlaceKind, string[]>();
  for (const { name, value } of values(work, "extension_additions")) {
    if (name !== "UI surfaces") continue;
    const kind = Object.keys(PLACES).find((one) => value.startsWith(one)) as
      | keyof typeof PLACES
      | undefined;
    if (!kind) continue;
    const label = value.slice(kind.length).replace(/^:\s*/, "").trim();
    const names = found.get(PLACES[kind]) ?? [];
    if (label && !names.includes(label)) names.push(label);
    found.set(PLACES[kind], names);
  }
  return Object.values(PLACES).flatMap((kind) => {
    const names = found.get(kind);
    return names ? [{ kind, names }] : [];
  });
}

const HOOKS: Record<string, string> = {
  "Message content processor": "Changes messages before they are saved",
  "World info interceptor": "Decides which lorebook entries are added",
};
const spoken = (event: string) => event.replace(/_/g, " ").toLowerCase();

// what it changes in a prompt is already said by its permissions, so only the rest is listed
function addsOf(work: WorkDetail, tavern: boolean) {
  const all = values(work, "extension_additions");
  const of = (group: string) => [
    ...new Set(
      all.filter((one) => one.name === group).map((one) => one.value.trim()),
    ),
  ];
  const hooks = of("Generation hooks");
  return [
    { name: "Commands", values: of("Commands") },
    { name: "Macros", values: of("Macros") },
    { name: "Tools for the AI", values: of("Tools") },
    tavern
      ? { name: "Runs on these events", values: hooks.map(spoken) }
      : {
          name: "In the background",
          values: hooks.flatMap((one) => HOOKS[one] ?? []),
        },
  ].filter((one) => one.values.length);
}

const GITHUB = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+?(?=\.git$|\/|#|$)/i;

// links inside a README point at files beside it, so they are followed back to its repository
export function followed(text: string, repository?: string): string {
  const home = repository?.match(GITHUB)?.[0];
  return text
    .replace(/<p[^>]*>\s*\(?<a href="#[^"]*">back to top<\/a>\)?\s*<\/p>/gi, "")
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)|!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(
      /\]\((?!\w+:|#|\/\/)(?:\.?\/)?([^)\s]+)\)/g,
      home ? `](${home}/blob/HEAD/$1)` : "]()",
    )
    .trim();
}

const BULLET = /^[-*•]\s+/;
const ROW = /^\|\s*\*\*(.+?)\*\*\s*\|\s*(.+?)\s*\|?$/;
const RULE = /^\|[\s|:-]*$/;
const LABELLED = /^\*\*([^*]+?)[.:]?\*\*\s*[-–—:.]*\s*([\s\S]*)$/;
const MOST_LETTERS = 460;
const FEWEST = 3;

function labelled(text: string): Feature {
  const said = text.match(LABELLED);
  return said?.[2]
    ? { name: plain(said[1]), text: said[2] }
    : { name: "", text };
}

export function featuresOf(text: string): Told {
  const whole = { features: [], before: text, after: "" };
  const [before, ...parts] = text.split(/^#{2,4}\s+/m);
  const listed = before.split("\n").some((line) => BULLET.test(line));
  const found: Feature[] = [];
  const lead: string[] = [];
  const after: string[] = [];
  if (parts.length >= FEWEST && !listed) {
    lead.push(before);
    for (const part of parts) {
      const [name, ...rest] = part.split("\n");
      found.push({ name: plain(name), text: rest.join("\n").trim() });
    }
  } else {
    for (const line of text.split("\n")) {
      const row = line.match(ROW);
      if (after.length) after.push(line);
      else if (row) found.push({ name: plain(row[1]), text: row[2] });
      else if (BULLET.test(line))
        found.push(labelled(line.replace(BULLET, "")));
      else if (RULE.test(line) || !line.trim())
        (found.length ? [] : lead).push(line);
      else if (!found.length) lead.push(line);
      else if (/^\s{2,}/.test(line))
        found[found.length - 1].text += `\n${line.trim()}`;
      else after.push(line);
    }
  }
  const fits =
    found.length >= FEWEST &&
    found.every((one) => one.text && one.text.length < MOST_LETTERS);
  return fits
    ? {
        features: found,
        before: lead
          .filter((line) => !/^\|/.test(line))
          .join("\n")
          .trim(),
        after: after.join("\n").trim(),
      }
    : whole;
}

const WHAT =
  /\bfeatures?\b|^what (it|you|i)\b|at a glance|highlights|^why\b|^nice things/i;
const CONTENTS = /^(table of )?contents$/i;

function readmeOf(work: WorkDetail, repository?: string): Topic[] {
  const found = work.blocks.flatMap((block) =>
    block.hidden
      ? []
      : block.elements.flatMap((one) => {
          if (one.role || one.isEmpty) return [];
          const { text = "", texts = [] } = one.content as {
            text?: string;
            texts?: { name?: string; text: string }[];
          };
          return [
            { title: block.title, text, path: ["text"] },
            ...texts.map((each, at) => ({
              title: each.name || block.title,
              text: each.text,
              path: ["texts", at, "text"],
            })),
          ].flatMap((each) => {
            const written = followed(each.text, repository);
            return written && !CONTENTS.test(each.title ?? "")
              ? [
                  {
                    title: (each.title ?? "").trim(),
                    text: written,
                    spot: { part: one.id, path: each.path },
                  },
                ]
              : [];
          });
        }),
  );
  const met = new Map<string, Topic>();
  for (const { spot, text, title } of found) {
    const before = met.get(title);
    met.set(title, {
      title,
      text: before ? `${before.text}\n\n${text}` : text,
      spot: before ? undefined : spot,
    });
  }
  return [...met.values()];
}

export function extensionView(work: WorkDetail): ExtensionView {
  const name = shortName(work.name);
  const links =
    (element(work, "extension_links")?.content as LinkListContent | undefined)
      ?.links ?? [];
  const link = (label: string) => links.find((one) => one.label === label)?.url;
  const repository = link("Repository");
  const lowest = values(work, "extension_details").find((one) =>
    one.name?.startsWith("Minimum"),
  );
  const tavern = !work.appFormats.some((one) => one.id === "lumiverse");
  const asked = [
    "extension_granted_permissions",
    "extension_approved_permissions",
  ].flatMap((role) =>
    (
      (element(work, role)?.content as TextSetContent | undefined)?.texts ?? []
    ).map((one) => one.name ?? ""),
  );
  const readme = readmeOf(work, repository);
  const intro = readme.find((one) => one.title === "About");
  const what = readme.find((one) => one !== intro && WHAT.test(one.title));
  const blurb = premiseOf(work, name);
  const opening = intro?.text ?? "";
  return {
    short: name,
    called: { one: "part", many: "parts" },
    premise: blurb,
    lines: [],
    lore: [],
    captions: captionsOf(work),
    notes: "",
    app: tavern ? "SillyTavern" : "Lumiverse",
    intro: plain(opening) === plain(blurb) ? "" : opening,
    spots: { intro: intro?.spot, told: what?.spot },
    told: featuresOf(what?.text ?? ""),
    heading: what?.title ?? "",
    readme: readme.filter((one) => one !== intro && one !== what),
    places: placesOf(work),
    adds: addsOf(work, tavern),
    permissions: permissionChoices(asked),
    risks: permissionRisks(asked),
    repository,
    homepage: link("Homepage"),
    needs: work.extensionDependencies,
    lowest: lowest?.value ?? "",
  };
}
