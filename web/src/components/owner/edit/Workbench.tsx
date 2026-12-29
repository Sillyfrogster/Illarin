"use client";

import { ArrowLeft, Heading, Plus } from "lucide-react";
import {
  type DragEvent,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { EditPart, PartContent } from "@/components/owner/save-part";
import { Button } from "@/components/ui/button";
import { found } from "@/components/work-page/find";
import { Step } from "@/components/work-page/Reader";
import { SearchBox } from "@/components/work-page/SearchBox";
import { cn, focusRing } from "@/lib/cn";
import {
  changed,
  contentOf,
  freshHeading,
  freshItem,
  freshLook,
  hasSections,
  type Item,
  isHeading,
  isList,
  lastIn,
  MAIN,
  moved,
  type Node,
  nameOf,
  nodesOf,
  replaced,
  sectionOf,
  without,
} from "@/lib/item-list";
import { nameSlot } from "@/lib/preset-slots";
import { calledIn, isEmpty, isKeyed, nameless } from "./called";
import { HeadingForm } from "./HeadingForm";
import { ItemForm } from "./ItemForm";
import { LookForm, useLooseTexts } from "./LookForm";
import { PartForm } from "./PartForm";
import { NAMELESS, type Row, Rows, sameRows } from "./Rows";
import { AddPictures, usePictures } from "./use-pictures";

const SEARCHED = 12;

type Write = (
  part: string,
  content: PartContent,
  key: string,
  reveals?: boolean,
) => void;

function stateOf(item: Item): Row["state"] {
  if ("marker" in item && item.marker && !item.text) return "App";
  if ("enabled" in item && !item.enabled) return "Off";
  if ("private" in item && item.private) return "Private";
  return "constant" in item && item.constant ? "Always on" : "";
}

const textOf = (item?: Item): string => {
  if (!item) return "";
  if ("mediaId" in item) {
    const { description, personality, scenario } = item.look ?? {};
    return [description, personality, scenario].filter(Boolean).join("\n");
  }
  if ("text" in item) return item.text;
  if ("find" in item) return `${item.find}\n${item.replace}`;
  if ("css" in item) return item.css;
  if ("widget" in item) return `${item.name}\n${item.description ?? ""}`;
  if ("lumiaName" in item)
    return `${item.lumiaDefinition}\n${item.lumiaPersonality}\n${item.lumiaBehavior}`;
  return "";
};

// camera file names are mostly digits
const lookName = (file: string) => {
  const name = file.replace(/[_-]+/g, " ").trim();
  return /^\p{L}{3,}( \p{L}+)*( \d{1,2})?$/u.test(name)
    ? name[0].toUpperCase() + name.slice(1)
    : undefined;
};

function rowsOf(
  from: EditPart,
  nodes: Node[],
  thumb: (id: string) => string | undefined,
): Row[] {
  const { content, id: part, name } = from;
  const keyed = isKeyed(from);
  if (!isList(content))
    return [
      {
        fixed: true,
        heading: false,
        id: part,
        keys: [],
        name,
        part,
        state: isEmpty(content) ? "Empty" : "",
        text: "text" in content ? content.text : "",
      },
    ];
  return nodes.map((node, at) => ({
    fixed: keyed || node.id === MAIN,
    heading: isHeading(node),
    id: node.id,
    keys: node.item && "keys" in node.item ? node.item.keys : [],
    name:
      (keyed ? nameSlot(nameOf(node)).name : nameOf(node)) ||
      (isHeading(node) ? "" : nameless(node, at, content)),
    part,
    picture:
      node.item && "mediaId" in node.item
        ? thumb(node.item.mediaId)
        : undefined,
    state: node.item ? stateOf(node.item) : "",
    text: textOf(node.item),
  }));
}

// a preset without groups gets heading prompts, since SillyTavern has no groups
export function Workbench({
  id: wantedId,
  onPick,
  onWrite,
  parts: all,
}: {
  id?: string;
  onPick: (id?: string) => void;
  onWrite: Write;
  parts: EditPart[];
}) {
  const parts = useMemo(() => all.filter((one) => !one.beside), [all]);
  const [listed, setListed] = useState(!wantedId);
  const [wanted, setWanted] = useState("");
  const [fresh, setFresh] = useState<string>();
  const [over, setOver] = useState(false);
  const query = useDeferredValue(wanted.trim().toLowerCase());
  const list = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLElement>(null);

  const changing = useRef<string>(undefined);
  const covers = usePictures("avatar_alt", (ids, names) => {
    const replaces = changing.current;
    changing.current = undefined;
    const now = nodes.find((one) => one.id === replaces);
    if (now)
      write(
        replaced(nodes, now.id, changed(now, { mediaId: ids[0] })),
        `${now.id} picture`,
      );
    else if (!replaces)
      add(...ids.map((one, at) => freshLook(one, lookName(names[at]))));
  });
  const { thumb } = covers;
  const shelves = useMemo(
    () =>
      parts.map((part) => {
        const nodes = isList(part.content) ? nodesOf(part.content) : [];
        return { nodes, part, rows: rowsOf(part, nodes, thumb) };
      }),
    [parts, thumb],
  );
  const items = useMemo(
    () => shelves.flatMap(({ rows }) => rows.filter((one) => !one.heading)),
    [shelves],
  );
  const matches = useMemo(
    () => (query ? found(items, query) : items),
    [items, query],
  );
  const shown = shelves.map(({ part, rows }) => ({
    part,
    rows: query ? matches.filter((one) => one.part === part.id) : rows,
  }));
  const id =
    wantedId &&
    shelves.some(({ rows }) => rows.some((one) => one.id === wantedId))
      ? wantedId
      : (items[0]?.id ?? shelves.find(({ rows }) => rows.length)?.rows[0]?.id);
  const shelf =
    shelves.find(({ rows }) => rows.some((one) => one.id === id)) ?? shelves[0];
  const { nodes, part } = shelf;
  const { content } = part;
  const picked = nodes.find((one) => one.id === id);
  const at = matches.findIndex((one) => one.id === id);
  const called = calledIn(part);
  const isLooks = "looks" in content;
  const loose = useLooseTexts(isLooks);
  const many = parts.every((one) => calledIn(one).many === called.many)
    ? called.many
    : "parts";
  const alone =
    parts.length === 1 && !isList(content) ? shelf.rows[0] : undefined;

  const write = (next: Node[], key: string, reveals?: boolean) => {
    if (isList(content))
      onWrite(part.id, contentOf(next, content) as PartContent, key, reveals);
  };

  const pick = useCallback(
    (next: string) => {
      onPick(next);
      setListed(false);
      setFresh(undefined);
      page.current?.scrollTo(0, 0);
    },
    [onPick],
  );

  const move = useRef<(id: string, after?: string) => void>(() => {});
  move.current = (moving, after) => {
    const own = shelves.find(({ nodes }) =>
      nodes.some((one) => one.id === moving),
    );
    if (!own || !isList(own.part.content)) return;
    onWrite(
      own.part.id,
      contentOf(
        moved(own.nodes, moving, after),
        own.part.content,
      ) as PartContent,
      `move ${moving}`,
    );
  };
  const drop = useCallback(
    (moving: string, after?: string) => move.current(moving, after),
    [],
  );

  function add(...added: Node[]) {
    const [node] = added;
    const after =
      id && isHeading(node) ? lastIn(nodes, sectionOf(nodes, id) ?? id) : id;
    const to = nodes.findIndex((one) => one.id === after) + 1;
    write(
      [...nodes.slice(0, to), ...added, ...nodes.slice(to)],
      `add ${node.id}`,
    );
    setWanted("");
    pick(node.id);
    setFresh(node.id);
  }

  function remove(gone: string) {
    const from = nodes.findIndex((one) => one.id === gone);
    const next = nodes[from + 1] ?? nodes[from - 1];
    write(without(nodes, gone), `remove ${gone}`);
    onPick(next?.id);
    setListed(true);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: The row is found again whenever it lands somewhere else.
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>(
      `[data-id="${CSS.escape(id ?? "")}"]`,
    );
    if (!box?.offsetParent || !row) return;
    const above = row.offsetTop < box.scrollTop + row.offsetHeight;
    const below =
      row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight;
    if (above || below) box.scrollTop = row.offsetTop - box.clientHeight / 3;
  }, [id, listed, at]);

  const change = (some: Partial<Item>, reveals?: boolean) => {
    if (!picked?.item) return;
    write(
      replaced(nodes, picked.id, changed(picked, some)),
      `${picked.id} ${Object.keys(some)}`,
      reveals,
    );
  };
  const section = {
    all: nodes.filter(isHeading).map((one) => ({
      value: one.id,
      label: nameOf(one) || NAMELESS,
    })),
    now: id ? (sectionOf(nodes, id) ?? "") : "",
    onPick: (to: string) =>
      id && write(moved(nodes, id, lastIn(nodes, to)), `move ${id}`),
  };

  const newLook = (primary = false) => (
    <AddPictures
      adding={covers.adding}
      className={primary ? undefined : "flex-1"}
      many
      onFiles={(files) => {
        changing.current = undefined;
        void covers.add(files);
      }}
      variant={primary ? "primary" : undefined}
    >
      {primary ? "Add a look" : "New look"}
    </AddPictures>
  );
  const drag = (on: boolean) => (event: DragEvent) => {
    if (!isLooks || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setOver(on);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: The button for a new look does the same.
    <div
      className={cn(
        "grid min-h-0 flex-1 grid-cols-1",
        !alone && "lg:grid-cols-[21rem_minmax(0,1fr)]",
        over && "bg-fill",
      )}
      onDragLeave={drag(false)}
      onDragOver={drag(true)}
      onDrop={(event) => {
        if (!isLooks || !event.dataTransfer.files.length) return;
        drag(false)(event);
        changing.current = undefined;
        void covers.add(event.dataTransfer.files);
      }}
    >
      {alone ? null : (
        <div
          className={cn(
            "flex min-h-0 flex-col lg:border-r lg:border-rule",
            !listed && "max-lg:hidden",
          )}
        >
          {items.length > SEARCHED ? (
            <SearchBox
              className="mx-4 mt-4 mb-1 shrink-0 px-3.5"
              label="Search"
              many={many}
              onChange={setWanted}
              total={items.length}
              value={wanted}
            />
          ) : null}
          <div
            className="relative min-h-0 flex-1 overflow-y-auto px-4 py-3 [scrollbar-color:var(--v-edge)_transparent] [scrollbar-width:thin]"
            ref={list}
          >
            {shown.map(({ part: one, rows }) => (
              <Shelf
                current={id}
                key={one.id}
                name={
                  parts.length > 1 && isList(one.content) ? one.name : undefined
                }
                none={query ? undefined : `No ${calledIn(one).many} yet`}
                onMove={drop}
                onOpen={pick}
                query={query}
                rows={rows}
              />
            ))}
            {query && !matches.length ? (
              <p className="px-3 py-3 text-ui text-mute">
                Nothing mentions “{wanted.trim()}”.
              </p>
            ) : null}
          </div>
          {shelves.some((one) => isList(one.part.content)) ? (
            <div className="flex gap-2 border-t border-rule px-4 py-3 empty:hidden">
              {isLooks ? (
                items.length ? (
                  newLook()
                ) : null
              ) : isList(content) && !isKeyed(part) ? (
                <Button
                  className="flex-1"
                  onClick={() => add(freshItem(content, picked?.item))}
                >
                  <Plus aria-hidden="true" /> New {called.one}
                </Button>
              ) : null}
              {hasSections(content) ? (
                <Button
                  className="flex-1"
                  onClick={() =>
                    add(
                      freshHeading(
                        content,
                        "groups" in content && Boolean(content.groups?.length),
                      ),
                    )
                  }
                  variant="ghost"
                >
                  <Heading aria-hidden="true" /> New section
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
      <section
        aria-label={picked ? nameOf(picked) || `New ${called.one}` : part.name}
        className={cn(
          "min-h-0 overflow-y-auto [scrollbar-color:var(--v-edge)_transparent] [scrollbar-width:thin]",
          listed && !alone && "max-lg:hidden",
        )}
        ref={page}
      >
        <div className="@container mx-auto flex min-h-full w-full max-w-[68rem] flex-col px-(--gutter) py-6 lg:px-12 lg:py-12">
          {alone ? null : (
            <button
              className={cn(
                "mb-5 flex cursor-pointer items-center gap-2 self-start rounded-chip text-ui font-semibold text-accent lg:hidden",
                focusRing,
              )}
              onClick={() => setListed(true)}
              type="button"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              All {many}
            </button>
          )}
          <div className="flex-1" key={id ?? part.id}>
            {!isList(content) ? (
              <PartForm
                onChange={(next, key) =>
                  onWrite(part.id, next, `${part.id} ${key}`)
                }
                part={part}
              />
            ) : !picked && isLooks ? (
              <div className="grid min-h-[50svh] place-content-center justify-items-center gap-5 text-center">
                <p className="max-w-88 text-article leading-relaxed text-mute">
                  A look is another cover for this character. It can have its
                  own text and greeting too.
                </p>
                {newLook(true)}
              </div>
            ) : !picked ? (
              <Button onClick={() => add(freshItem(content))} variant="primary">
                <Plus aria-hidden="true" /> New {called.one}
              </Button>
            ) : isHeading(picked) ? (
              <HeadingForm
                fresh={fresh === picked.id}
                many={called.many}
                node={picked}
                onChange={(next) =>
                  write(replaced(nodes, picked.id, next), `${picked.id} name`)
                }
                onRemove={() => remove(picked.id)}
              />
            ) : picked.item && "mediaId" in picked.item ? (
              <LookForm
                fresh={fresh === picked.id}
                item={picked.item}
                loose={loose}
                onChange={change}
                onGreetings={(texts) =>
                  onWrite("greetings", { texts }, `${picked.id} look`)
                }
                onPicture={(file) => {
                  changing.current = picked.id;
                  void covers.add([file]);
                }}
                onRemove={() => remove(picked.id)}
                own={all}
                picture={covers.whole(picked.item.mediaId)}
                saving={covers.adding && changing.current === picked.id}
                unnamed={nameless(picked, nodes.indexOf(picked), content)}
              />
            ) : (
              <ItemForm
                called={called.one}
                files={
                  picked.id === MAIN && "assets" in content
                    ? {
                        all: content.assets ?? [],
                        onChange: (assets) =>
                          onWrite(part.id, { ...content, assets }, "files"),
                      }
                    : undefined
                }
                fresh={fresh === picked.id}
                keyed={isKeyed(part)}
                main={picked.id === MAIN}
                node={picked}
                onChange={change}
                onRemove={() => remove(picked.id)}
                section={section}
              />
            )}
          </div>
          {at < 0 || matches.length < 2 ? null : (
            <nav
              aria-label="Next and previous"
              className="mt-14 flex justify-between gap-4"
            >
              <Step entry={matches[at - 1]} onOpen={pick} way={-1} />
              <Step entry={matches[at + 1]} onOpen={pick} way={1} />
            </nav>
          )}
        </div>
      </section>
    </div>
  );
}

// rows are drawn again only when something they show has changed
function Shelf({
  name,
  none,
  rows,
  ...rest
}: {
  current?: string;
  name?: string;
  none?: string;
  onMove: (id: string, after?: string) => void;
  onOpen: (id: string) => void;
  query: string;
  rows: Row[];
}) {
  const drawn = useRef(rows);
  if (rest.query || !sameRows(drawn.current, rows)) drawn.current = rows;
  if (rest.query && !rows.length) return null;
  return (
    <>
      {name ? (
        <h2 className="px-3 pt-4 pb-1.5 text-meta font-semibold text-mute">
          {name}
        </h2>
      ) : null}
      <Rows {...rest} rows={drawn.current} />
      {rows.length || !none ? null : (
        <p className="px-3 py-2 text-ui text-mute">{none}</p>
      )}
    </>
  );
}
