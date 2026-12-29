"use client";

import dynamic from "next/dynamic";
import {
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { editorOf, toolOf } from "@/components/owner/edit-contents";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { THEMES } from "@/components/page-theme/themes";
import { cn } from "@/lib/cn";
import type { Look } from "@/lib/looks";
import {
  readSessionPreference,
  readWorkReveal,
  writeWorkReveal,
} from "@/lib/nsfw-preference";
import {
  type Added,
  drawsGuide,
  FIRST,
  isGuide,
  type PageTheme,
  sectionsOf,
  themeStyle,
  type Worn,
  withGuide,
} from "@/lib/page-theme";
import type { PageView } from "@/lib/page-view";
import { useLeaveWarning } from "@/lib/use-leave-warning";
import type { FrameView } from "@/lib/work-view";
import { AddedSection } from "./AddedSection";
import { Bar } from "./Bar";
import { Dock } from "./Dock";
import { loadLiveText } from "./Editable";
import { Effect } from "./Effect";
import { fold, glide } from "./glide";
import { Piece } from "./Piece";
import {
  type Built,
  type Change,
  loreIndex,
  type Page,
  PageProvider,
  type Parts,
} from "./page-context";
import { Reader } from "./Reader";
import { type Fact, Top, type TopParts } from "./Top";

// each loads only on a page that shows it
const customize = () => import("./Customize");
const Customize = dynamic(() => customize().then((all) => all.Customize));
const Editor = dynamic(() =>
  import("@/components/owner/edit/Editor").then((all) => all.Editor),
);
const JapaneseFonts = dynamic(() =>
  import("./JapaneseFonts").then((all) => all.JapaneseFonts),
);
const About = dynamic(() =>
  import("@/components/owner/About").then((all) => all.About),
);

const SAME_CHANGE = 900;
const NO_LOOKS: Look[] = [];
const noWear = () => {};
// marks a history step made by opening an entry, which closing steps back over
const OPENED = "openedEntry";
const SHELVES: Record<string, string> = {
  pack: "items",
  preset: "prompts",
  theme: "code",
};

// the entry named in the address, or an empty one when the reader is open at its start
function placed(): string | undefined {
  const [tab, item] = location.hash.slice(1).split("/");
  return /^(lorebook|prompts|code|items)$/.test(tab) && item !== undefined
    ? decodeURIComponent(item)
    : undefined;
}

export type FrameParts = {
  actions: ReactNode;
  creator: ReactNode;
  end: ReactNode;
  facts: Fact[];
  inBar: ReactNode;
  more: ReactNode;
  opened?: boolean;
  start: PageTheme;
  view: FrameView;
};

export function PageFrame({
  actions,
  built: all,
  content: written,
  creator,
  Details: Given,
  end,
  face,
  facts,
  inBar,
  Layouts,
  Lead,
  LeadOptions,
  look,
  looks = NO_LOOKS,
  more,
  onDone,
  opened = false,
  Opening = Top,
  parts,
  Reading,
  start,
  unsaved = false,
  usual = FIRST,
  view: drawn,
  wear = noWear,
}: FrameParts & {
  built: Built[];
  content: PageView;
  face?: string | null;
  look?: Look;
  looks?: Look[];
  wear?: Page["wear"];
  onDone?: (look: PageTheme, changed: boolean) => Promise<boolean>;
  Opening?: ComponentType<TopParts>;
  parts: Parts;
  unsaved?: boolean;
  usual?: PageTheme;
} & Pick<Page, "Details" | "Layouts" | "Lead" | "LeadOptions" | "Reading">) {
  const owner = useMaybeOwner();
  const Details = owner ? About : Given;
  const [theme, setTheme] = useState<PageTheme>(start);
  const [saved, setSaved] = useState<PageTheme>(start);
  const [past, setPast] = useState<PageTheme[]>([]);
  const [editing, setEditing] = useState(opened);
  const [settled, setSettled] = useState(false);
  const [picked, setPicked] = useState<string>();
  const [revealed, setRevealed] = useState(false);
  const [entry, setEntry] = useState<string>();
  const [art, setArt] = useState<string>();
  const { captions } = theme;
  const words = owner?.words;
  const view = useMemo(
    () =>
      words
        ? {
            ...drawn,
            adult: words.isNsfw === true,
            name: words.name,
            tags: words.tags.map((label) => ({
              label,
              value: label.toLowerCase(),
            })),
          }
        : drawn,
    [drawn, words],
  );
  const content = useMemo(
    () => ({
      ...written,
      captions: { ...written.captions, ...captions },
      premise: words?.blurb.trim() || written.premise,
    }),
    [captions, words, written],
  );
  const info = useRef<HTMLDivElement>(null);
  const last = useRef({ keys: "", at: 0 });

  const edits = Boolean(owner || onDone);
  useEffect(() => {
    if (!edits) return;
    void customize();
    void loadLiveText();
  }, [edits]);

  const changed = theme !== saved;
  useLeaveWarning(Boolean(onDone) && (unsaved || changed));
  async function finish() {
    const done = !onDone || (await onDone(theme, changed));
    if (done) setSaved(theme);
    return done;
  }

  const epoch = owner?.epoch ?? 0;
  const arriving = useRef(start);
  arriving.current = start;
  useEffect(() => {
    if (!epoch) return;
    setTheme(arriving.current);
    setPast([]);
    setPicked(undefined);
  }, [epoch]);

  useEffect(() => {
    if (opened) history.replaceState(null, "", location.pathname);
  }, [opened]);

  useEffect(() => {
    const read = () => setEntry(placed());
    read();
    addEventListener("popstate", read);
    return () => removeEventListener("popstate", read);
  }, []);

  useEffect(() => {
    if (view.adult)
      setRevealed(
        readWorkReveal(view.id) || readSessionPreference() === "shown",
      );
  }, [view.adult, view.id]);

  const shelf = SHELVES[view.type] ?? "lorebook";
  const go = useCallback(
    (next?: string) => {
      const inside = placed() !== undefined;
      setEntry(next);
      const { pathname, search } = location;
      if (next !== undefined) {
        const hash = `#${shelf}/${encodeURIComponent(next)}`;
        if (inside)
          history.replaceState({ [OPENED]: history.state?.[OPENED] }, "", hash);
        else history.pushState({ [OPENED]: true }, "", hash);
      } else if (history.state?.[OPENED]) history.back();
      else history.replaceState(null, "", pathname + search);
    },
    [shelf],
  );
  const open = useCallback(
    (next: string) => {
      const card =
        next && placed() === undefined
          ? document.querySelector(`[data-entry="${CSS.escape(next)}"]`)
          : null;
      if (!card) return go(next);
      card.classList.add("opened");
      glide("open", () => {
        card.classList.remove("opened");
        go(next);
      });
    },
    [go],
  );

  const keepLook = owner?.keepLook;
  const newest = useRef(theme);
  newest.current = theme;
  const keep = useCallback(
    (make: (now: PageTheme) => PageTheme) => {
      const next = make(newest.current);
      newest.current = next;
      setTheme(next);
      if (keepLook) keepLook(next);
    },
    [keepLook],
  );

  const change: Change = useCallback(
    (part, how) => {
      const keys = Object.keys(part).join();
      const now = Date.now();
      const same =
        !how &&
        last.current.keys === keys &&
        now - last.current.at < SAME_CHANGE;
      last.current = { keys, at: now };
      if (!same) setPast((before) => [...before.slice(-40), theme]);
      const apply = () => keep((before) => ({ ...before, ...part }));
      if (!how) apply();
      else if (how === "move") glide("move", apply);
      else if (how instanceof Element) void fold("wear", apply, () => how);
      else glide("paint", apply, how);
    },
    [keep, theme],
  );

  const guide = owner?.guide;
  useEffect(() => {
    if (!guide) return;
    guide.current = {
      read: (id) =>
        newest.current.added.filter(isGuide).find((one) => one.id === id)?.text,
      write: (id, text) =>
        change({
          added: newest.current.added.map((one) =>
            one.id === id && isGuide(one) ? { ...one, text } : one,
          ),
        }),
    };
    return () => {
      guide.current = null;
    };
  }, [change, guide]);

  const wears: Worn =
    Opening === Top && view.supportedMonths ? theme.worn : "none";
  const worn = wears === "none" ? undefined : THEMES[wears];
  const style = worn
    ? { ...FIRST.style, accent: theme.style.accent }
    : theme.style;
  const Begin = worn?.Opening ?? Opening;
  const built = useMemo(
    () => all.filter((one) => !one.empty?.(theme)),
    [all, theme],
  );
  const sections = useMemo(
    () => sectionsOf(theme, built, drawsGuide(view.type)),
    [built, theme, view.type],
  );
  const seen = view.asksAge
    ? []
    : sections.filter((id) => !theme.hidden.includes(id));

  const see = (id: string) =>
    setTimeout(
      () =>
        document
          .getElementById(id)
          ?.scrollIntoView({ behavior: "smooth", block: "center" }),
      80,
    );

  function add(kind: Added["kind"], at: number) {
    const id = `${kind}-${Date.now()}`;
    const fresh: Record<Added["kind"], Added> = {
      quote: {
        id,
        kind: "quote",
        line: content.lines[0] ?? "",
        picture: view.pictures.find((one) => one.width > one.height)?.id,
      },
      picture: {
        id,
        kind: "picture",
        picture: view.pictures[1]?.id ?? view.pictures[0]?.id,
        caption: "",
      },
      text: { id, kind: "text", title: "", text: "" },
      cast: { id, kind: "cast", title: "Characters", people: [] },
    };
    change(
      {
        added: [...theme.added, fresh[kind]],
        order: [...sections.slice(0, at), id, ...sections.slice(at)],
      },
      "move",
    );
    setPicked(id);
    see(id);
  }

  function move(id: string, by: number) {
    const from = sections.indexOf(id);
    const to = from + by;
    if (to < 0 || to >= sections.length) return;
    const order = sections.filter((one) => one !== id);
    order.splice(to, 0, id);
    change({ order }, "move");
    see(id);
  }

  function drop(id: string) {
    const own = theme.added.some((one) => one.id === id);
    if (picked === id) setPicked(undefined);
    change(
      own
        ? { added: theme.added.filter((one) => one.id !== id) }
        : { hidden: [...theme.hidden, id] },
      "move",
    );
  }

  const lore = useMemo(
    () => loreIndex(Reading ? [] : content.lore, content.short),
    [content, Reading],
  );
  const clear = !view.adult || view.preference === "shown" || revealed;
  const edit = (on: boolean) => {
    wear();
    glide("move", () => {
      setEditing(on);
      setSettled(true);
      setPicked(undefined);
    });
  };
  const writing = Boolean(owner && editing);
  const itemEditor = (script: boolean) =>
    writing && view.type !== "profile"
      ? editorOf(owner, toolOf(view.type, script))?.start
      : undefined;
  const page: Page = {
    add,
    art,
    built,
    change,
    clear,
    close: () => go(),
    content,
    Details,
    dressed: { ...themeStyle(style), ...worn?.dress?.(view, theme) },
    drop,
    edit,
    editing,
    writing,
    opensEditor: Boolean(itemEditor(false)),
    entry,
    Layouts,
    Lead,
    LeadOptions,
    look,
    looks,
    lore,
    move,
    open: (id) => {
      const script = content.lore.find((one) => one.id === id)?.script;
      const start = itemEditor(Boolean(script));
      if (start) start(id || undefined);
      else open(id);
    },
    parts,
    pick: setPicked,
    picked,
    Reading,
    picture: (id) => view.pictures.find((one) => one.id === id),
    sections,
    setArt,
    show: () => {
      setRevealed(true);
      writeWorkReveal(view.id);
    },
    source: (url) => (clear ? url.replace("_blurred/", "/") : url),
    theme,
    view,
    wear,
    wears,
  };

  const backdrop = page.picture(style.backdrop);
  const japanese = /--font-(mincho|pop)/.test(
    Object.values(page.dressed).join(),
  );
  return (
    <PageProvider value={page}>
      <div
        className={cn(
          "page relative isolate pb-chapter",
          view.asksAge && "min-h-[calc(100svh-var(--header-height))]",
        )}
        data-boxes={style.boxes}
        data-editing={editing}
        data-settled={settled}
        data-worn={worn ? wears : undefined}
        style={
          {
            ...page.dressed,
            ...(editing ? { "--dock": "var(--panel-width)" } : null),
          } as CSSProperties
        }
      >
        {japanese || editing ? <JapaneseFonts /> : null}
        <div aria-hidden="true" className="behind">
          <div>
            {backdrop ? (
              <span
                className="absolute inset-0 bg-cover bg-center"
                style={{
                  backgroundImage: `url("${page.source(backdrop.url)}")`,
                  opacity: 1 - style.dim,
                  ...(style.tiled
                    ? { backgroundSize: "22rem", backgroundRepeat: "repeat" }
                    : null),
                }}
              />
            ) : null}
          </div>
        </div>
        {style.effect === "none" ? null : (
          <div aria-hidden="true" className="weather">
            <div>
              <Effect kind={style.effect} />
            </div>
          </div>
        )}
        <div className="stage">
          <Begin
            actions={actions}
            closing={
              <>
                <div className="tail">{more}</div>
                <div className="tail">{end}</div>
              </>
            }
            creator={creator}
            facts={facts}
            info={info}
          >
            {seen.map((id) => {
              const added = theme.added.find((one) => one.id === id);
              const Draw =
                worn?.sections?.[id] ??
                built.find((one) => one.id === id)?.Draw;
              const inside = (
                <>
                  {added ? <AddedSection section={added} /> : null}
                  {Draw ? <Draw /> : null}
                </>
              );
              return (
                <Piece id={id} key={id}>
                  {worn?.Around ? (
                    <worn.Around id={id}>{inside}</worn.Around>
                  ) : (
                    inside
                  )}
                </Piece>
              );
            })}
          </Begin>
        </div>
        {Opening === Top && !worn ? <Dock info={info} /> : null}
        <Bar
          face={face}
          info={info}
          links={seen.flatMap(
            (id) => built.find((one) => one.id === id && !one.unlisted) ?? [],
          )}
        >
          {inBar}
        </Bar>
        <Reader />
        {owner ? <Editor /> : null}
        {editing ? (
          <Customize
            canUndo={past.length > 0}
            onDone={onDone && finish}
            onOpen={edit}
            onReset={(from) => {
              setPast((before) => [...before, theme]);
              setPicked(undefined);
              glide("paint", () => keep((now) => withGuide(usual, now)), from);
            }}
            onUndo={() => {
              const before = past.at(-1);
              if (before) glide("move", () => keep(() => before));
              setPast(past.slice(0, -1));
            }}
          />
        ) : null}
      </div>
    </PageProvider>
  );
}
