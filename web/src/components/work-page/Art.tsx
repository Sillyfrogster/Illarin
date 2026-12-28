"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Eye, Move } from "lucide-react";
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useRef,
  ViewTransition,
} from "react";
import { PausePictures } from "@/components/media/PausePictures";
import { PhoneCopy } from "@/components/media/PhoneCopy";
import { Button } from "@/components/ui/button";
import { ImageZoom } from "@/components/ui/image-zoom";
import { cn } from "@/lib/cn";
import { leaveCover, onGoingBack } from "@/lib/cover-return";
import { useMoving } from "@/lib/moving";
import type { PageTheme } from "@/lib/page-theme";
import { workCoverTransition } from "@/lib/view-transitions";
import type { FrameView, Picture } from "@/lib/work-view";
import { usePage } from "./page-context";

const SHAPED = { tall: 2 / 3, square: 1, wide: 16 / 10, circle: 1 } as const;
const STEP = 3;

export const framed = (theme: PageTheme) =>
  ["side", "sidebar", "center"].includes(theme.layout);

export function ratioOf(picture: Picture, theme: PageTheme): number {
  if (framed(theme) && theme.shape !== "original") return SHAPED[theme.shape];
  return Math.min(1.9, Math.max(0.6, picture.width / picture.height));
}

const UPPER = { x: 50, y: 25 };

const aim = (theme: PageTheme, view: FrameView) =>
  theme.at ?? (theme.top ? UPPER : (view.focus ?? UPPER));

// the creator's own framing, or the face when they have not set one
export function crop(theme: PageTheme, view: FrameView): CSSProperties {
  const { x, y } = aim(theme, view);
  return {
    objectPosition: `${x}% ${y}%`,
    transform: theme.zoom > 1 ? `scale(${theme.zoom})` : undefined,
    transformOrigin: `${x}% ${y}%`,
  };
}

export function Art({ shown }: { shown: Picture }) {
  const { art, clear, editing, picture, show, source, theme, view } = usePage();
  const now = picture(art) ?? shown;
  const over = now === shown ? undefined : now;
  const moves = clear && !view.asksAge && shown.moving;
  const moving = useMoving(moves ? source(moves) : undefined);
  const box = useRef<HTMLDivElement>(null);
  useEffect(
    () => onGoingBack(() => leaveCover(view.id, box.current)),
    [view.id],
  );
  return (
    <div
      className="top-art glides"
      data-frame={framed(theme) ? theme.style.frame : "none"}
      data-round={framed(theme) && theme.shape === "circle"}
      data-words={false}
      style={{ "--part": "top-art" } as CSSProperties}
    >
      <ViewTransition {...workCoverTransition(view.id)}>
        <div className="top-art-picture" data-card-art="" ref={box}>
          <ImageZoom
            alt={view.name}
            className="size-full"
            detailSrc={(over ? undefined : moving) ?? source(now.url)}
            disabled={view.asksAge}
            revealOnHover
          >
            <PhoneCopy
              url={moving ? undefined : shown.medium && source(shown.medium)}
            >
              {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
              <img
                alt={view.name}
                className="size-full object-cover"
                fetchPriority="high"
                src={moving ?? source(shown.url)}
                style={crop(theme, view)}
              />
            </PhoneCopy>
          </ImageZoom>
          <AnimatePresence>
            {over ? (
              <motion.span
                animate={{ "--sweep": "135%" }}
                className="art-over"
                exit={{ "--sweep": "0%" }}
                initial={{ "--sweep": "0%" }}
                key={over.id}
                style={{ backgroundImage: `url("${source(over.url)}")` }}
                transition={{ duration: 1.1, ease: [0.5, 0, 0.2, 1] }}
              />
            ) : null}
          </AnimatePresence>
          {clear || view.asksAge ? null : (
            <Button
              className="absolute top-1/2 left-1/2 z-2 -translate-1/2"
              onClick={show}
            >
              <Eye aria-hidden="true" /> Show picture
            </Button>
          )}
          {editing ? (
            <Hold shown={shown} />
          ) : moves ? (
            <PausePictures
              className={cn(
                "absolute bottom-3 left-3 z-2",
                framed(theme) &&
                  theme.shape === "circle" &&
                  "left-1/2 -translate-x-1/2",
              )}
            />
          ) : null}
        </div>
      </ViewTransition>
    </div>
  );
}

function Hold({ shown }: { shown: Picture }) {
  const { change, pick, picked, theme, view } = usePage();
  const at = aim(theme, view);
  const from = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const shift = (box: HTMLElement, x: number, y: number) => {
    const { height, width } = box.getBoundingClientRect();
    const scale =
      Math.max(width / shown.width, height / shown.height) * theme.zoom;
    const along = (by: number, room: number, from: number) =>
      room < 2 ? from : Math.min(100, Math.max(0, from - (by / room) * 100));
    change({
      at: {
        x: along(x, shown.width * scale - width, at.x),
        y: along(y, shown.height * scale - height, at.y),
      },
    });
  };
  const drag = (event: PointerEvent<HTMLButtonElement>) => {
    if (!from.current) return;
    const x = event.clientX - from.current.x;
    const y = event.clientY - from.current.y;
    if (!moved.current && Math.hypot(x, y) < 4) return;
    moved.current = true;
    from.current = { x: event.clientX, y: event.clientY };
    shift(event.currentTarget, x, y);
  };
  return (
    <button
      aria-label="Picture. Drag it, or use the arrow keys, to move it inside its frame"
      aria-pressed={picked === "top"}
      className="hold group/hold absolute inset-0 z-3 cursor-grab touch-none active:cursor-grabbing"
      onClick={() => {
        if (!moved.current) pick("top");
      }}
      onKeyDown={(event) => {
        const by = {
          ArrowLeft: [1, 0],
          ArrowRight: [-1, 0],
          ArrowUp: [0, 1],
          ArrowDown: [0, -1],
        }[event.key];
        if (!by) return;
        event.preventDefault();
        shift(event.currentTarget, by[0] * STEP * 4, by[1] * STEP * 4);
      }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        from.current = { x: event.clientX, y: event.clientY };
        moved.current = false;
      }}
      onPointerMove={drag}
      onPointerUp={() => {
        from.current = null;
      }}
      type="button"
    >
      <span className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full whitespace-nowrap bg-media/90 px-3.5 py-2 text-meta font-semibold text-on-media">
        <Move aria-hidden="true" className="size-3.5" /> Drag to move
      </span>
    </button>
  );
}

export function Face({ picture }: { picture: Picture }) {
  const { source, theme } = usePage();
  return (
    <div
      className="top-face glides"
      data-frame={theme.style.frame}
      data-words={false}
      style={{ "--part": "top-face" } as CSSProperties}
    >
      {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
      <img
        alt=""
        className={cn("block w-full object-cover object-top")}
        src={source(picture.url)}
      />
    </div>
  );
}
