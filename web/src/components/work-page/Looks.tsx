"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { PenLine, Plus } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { editorOf, TOOLS } from "@/components/owner/edit-contents";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Scroller } from "@/components/ui/scroller";
import { cn, focusRing } from "@/lib/cn";
import { type Look, lookCrop } from "@/lib/looks";
import { still } from "@/lib/still";
import type { Picture } from "@/lib/work-view";
import { crop } from "./Art";
import { usePage } from "./page-context";
import { More } from "./Section";

const MAIN = "main";
const SLOW = 1500;

// two rows of three
const FEW = 6;
const STACK = 3;
const ONLY = "Changes only the cover";
const TEXTS = ["description", "personality", "scenario"];

function changes({ greeting, roles }: Look): string {
  const texts = TEXTS.filter((role) => roles.includes(role));
  const parts = [
    ...(texts.length > 1 ? ["text"] : texts),
    ...(greeting ? ["greeting"] : []),
  ];
  return parts.length ? `Changes the ${parts.join(" and ")}` : ONLY;
}

// a slow picture never keeps the rest of the page waiting
function loaded(url: string) {
  const image = new Image();
  image.src = url;
  return Promise.race([
    image.decode().catch(() => {}),
    new Promise((done) => setTimeout(done, SLOW)),
  ]);
}

export function useLookEditor() {
  const { writing } = usePage();
  const editor = editorOf(useMaybeOwner(), TOOLS.looks);
  return writing ? editor : undefined;
}

export function Looks() {
  const editor = useLookEditor();
  const { content, dressed, editing, look, looks, source, theme, view, wear } =
    usePage();
  const [picked, setPicked] = useState(MAIN);
  const [open, setOpen] = useState(false);
  const [brought, setBrought] = useState<string>();
  const latest = useRef(MAIN);
  const row = useRef<HTMLDivElement>(null);
  const worn = look?.id ?? MAIN;
  useEffect(() => {
    latest.current = worn;
    setPicked(worn);
  }, [worn]);
  useEffect(() => {
    const strip = row.current;
    const tile = strip?.querySelector<HTMLElement>(
      `[data-look="${CSS.escape(picked)}"]`,
    );
    const port = strip?.parentElement;
    if (!tile || !port) return;
    const box = port.getBoundingClientRect();
    const at = tile.getBoundingClientRect();
    port.scrollBy({
      behavior: still() ? "auto" : "smooth",
      left: at.left + at.width / 2 - box.left - box.width / 2,
    });
  }, [picked]);
  const [cover] = view.pictures;
  if (!cover || view.asksAge) return null;
  if (editor && !looks.length)
    return (
      <div className="looks live relative z-4">
        <Button onClick={() => editor.start()}>
          <Plus aria-hidden="true" /> Add a look
        </Button>
      </div>
    );
  if (!looks.length || (editing && !editor)) return null;

  const fetched = ({ medium, url }: Picture) =>
    source(
      (matchMedia("(max-width: 639px)").matches ? medium : undefined) ?? url,
    );
  async function pick(id: string) {
    setPicked(id);
    latest.current = id;
    const next = looks.find((one) => one.id === id);
    if (next) await loaded(fetched(next.picture));
    if (latest.current === id) wear(next?.id);
  }
  const plain = looks.every((one) => changes(one) === ONLY);
  const main: Card = {
    id: MAIN,
    line: plain ? undefined : content.opens,
    name: "Main look",
    style: crop({ ...theme, zoom: 1 }, view),
    thumb: source(cover.thumb),
  };
  const cards: Card[] = [
    ...(editor ? [] : [main]),
    ...looks.map((one) => ({
      changes: plain ? undefined : changes(one),
      id: one.id,
      line: one.line,
      name: one.name,
      onNear: () => {
        new Image().src = fetched(one.picture);
      },
      style: lookCrop(one),
      thumb: source(one.picture.thumb),
    })),
  ];
  const many = cards.length > FEW;
  const first = many ? cards.slice(0, FEW - 1) : cards;
  const found = first.some((one) => one.id === brought)
    ? undefined
    : cards.find((one) => one.id === brought);
  const shown = found ? [...first.slice(0, -1), found] : first;
  const rest = cards.filter((one) => !shown.includes(one));
  return (
    <div
      className={cn("looks follow-in", editor && "live relative z-4")}
      data-count={many ? FEW : cards.length}
      data-plain={plain}
      style={{ "--at": 3 } as CSSProperties}
    >
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <p className="text-ui font-semibold text-ink" id="looks">
          {editor ? "Looks" : "Pick a look"}
        </p>
        {editor ? (
          <Button
            className="h-9 rounded-full font-semibold"
            onClick={() => editor.start()}
            variant="primary"
          >
            <PenLine aria-hidden="true" /> Edit looks
          </Button>
        ) : many ? (
          <span className="looks-every">
            <More onClick={() => setOpen(true)}>All {cards.length} looks</More>
          </span>
        ) : null}
      </div>
      <Scroller buttonClassName="top-1/2 -translate-y-1/2 pointer-coarse:hidden">
        <div className="looks-row" ref={row}>
          {editor
            ? shown.map((one) => (
                <button
                  className={cn("look-tile", focusRing)}
                  key={one.id}
                  onClick={() => editor.start(one.id)}
                  type="button"
                >
                  <span className="sr-only">Edit </span>
                  <Inside card={one} />
                </button>
              ))
            : null}
          {editor ? null : (
            <RadioGroup
              aria-labelledby="looks"
              className="contents"
              onValueChange={(id) => pick(String(id))}
              value={picked}
            >
              {shown.map((one) => (
                <Radio.Root
                  className={cn("look-tile", focusRing)}
                  data-look={one.id}
                  key={one.id}
                  onPointerEnter={one.onNear}
                  value={one.id}
                >
                  <Inside card={one} />
                </Radio.Root>
              ))}
            </RadioGroup>
          )}
          {many ? (
            <button
              className={cn("look-tile look-rest", focusRing)}
              onClick={() => (editor ? editor.start() : setOpen(true))}
              type="button"
            >
              <span className="look-stack">
                {rest.slice(0, STACK).map((one) => (
                  // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                  <img alt="" key={one.id} src={one.thumb} style={one.style} />
                ))}
              </span>
              <span className="look-words justify-center">
                <span className="text-ui leading-snug font-semibold text-ink">
                  All {cards.length} looks
                </span>
              </span>
            </button>
          ) : null}
        </div>
      </Scroller>
      {many ? (
        <Dialog onOpenChange={setOpen} open={open}>
          <DialogContent className="page max-w-[66rem]" style={dressed}>
            <DialogTitle className="px-5 pt-5 pb-4 text-article font-semibold sm:px-7">
              Pick a look
            </DialogTitle>
            <div className="looks-all" data-plain={plain}>
              {cards.map((one) => (
                <button
                  aria-pressed={one.id === picked}
                  className={cn("look-tile", focusRing)}
                  key={one.id}
                  onClick={() => {
                    setOpen(false);
                    setBrought(one.id);
                    void pick(one.id);
                  }}
                  onPointerEnter={one.onNear}
                  type="button"
                >
                  <Inside card={one} />
                </button>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

type Card = {
  changes?: string;
  id: string;
  line?: string;
  name: string;
  onNear?: () => void;
  style: CSSProperties;
  thumb: string;
};

function Inside({ card }: { card: Card }) {
  const { changes, line, name, style, thumb } = card;
  return (
    <>
      {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
      <img alt="" loading="lazy" src={thumb} style={style} />
      <span className="look-words">
        <span className="line-clamp-3 text-ui leading-snug font-semibold text-ink">
          {name}
        </span>
        {line ? <span className="look-line">{line}</span> : null}
        {changes ? (
          <span className="text-meta leading-snug text-mute">{changes}</span>
        ) : null}
      </span>
    </>
  );
}
