"use client";

import { Eye } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  ViewTransition,
} from "react";
import { Button } from "@/components/ui/button";
import { ImageZoom } from "@/components/ui/image-zoom";
import { usePage } from "@/components/work-page/page-context";
import { leaveCover, onGoingBack } from "@/lib/cover-return";
import type { Figure } from "@/lib/figure";
import { workCoverTransition } from "@/lib/view-transitions";
import type { Picture } from "@/lib/work-view";

const CUT = 0.03;
const SIDES = ["top", "right", "bottom", "left"];

export const cropped = (figure?: Figure) =>
  figure && SIDES.filter((_, side) => figure.cut[side] > CUT).join(" ");

export function Standing({
  children,
  cover,
  figure,
}: {
  children: ReactNode;
  cover: Picture;
  figure?: Figure;
}) {
  const place = figure
    ? {
        "--ratio": figure.width / figure.height,
        "--middle": figure.axis,
        "--head": figure.box[1],
        "--foot": figure.box[3],
      }
    : { "--ratio": cover.width / cover.height };
  return (
    <div
      className="garden-someone"
      data-whole={!figure}
      style={place as CSSProperties}
    >
      {children}
    </div>
  );
}

export function Someone({
  cover,
  figure,
}: {
  cover?: Picture;
  figure?: Figure;
}) {
  const { clear, editing, pick, picked, show, source, view } = usePage();
  const picture = useRef<HTMLDivElement>(null);
  useEffect(
    () => onGoingBack(() => leaveCover(view.id, picture.current)),
    [view.id],
  );
  if (!cover) return null;
  return (
    <Standing cover={cover} figure={figure}>
      <ViewTransition {...workCoverTransition(view.id)}>
        <div
          className="garden-picture"
          data-card-art=""
          data-cut={cropped(figure) || undefined}
          ref={picture}
        >
          <ImageZoom
            alt={view.name}
            detailSrc={source(cover.url)}
            {...(figure ? { plain: true } : { revealOnHover: true })}
          >
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt={view.name}
              src={figure ? figure.art : source(cover.url)}
            />
          </ImageZoom>
          {clear ? null : (
            <Button
              className="absolute top-[38%] left-1/2 z-2 -translate-1/2"
              onClick={show}
            >
              <Eye aria-hidden="true" /> Show picture
            </Button>
          )}
        </div>
      </ViewTransition>
      {editing ? (
        <button
          aria-label="Edit the theme"
          aria-pressed={picked === "top"}
          className="hold absolute inset-0 z-3 cursor-pointer"
          onClick={() => pick("top")}
          type="button"
        />
      ) : null}
    </Standing>
  );
}
