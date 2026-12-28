"use client";

import { Eye } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  ViewTransition,
} from "react";
import { PausePictures } from "@/components/media/PausePictures";
import { PhoneCopy } from "@/components/media/PhoneCopy";
import { Button } from "@/components/ui/button";
import { ImageZoom } from "@/components/ui/image-zoom";
import { usePage } from "@/components/work-page/page-context";
import { leaveCover, onGoingBack } from "@/lib/cover-return";
import { useMoving } from "@/lib/moving";
import { workCoverTransition } from "@/lib/view-transitions";
import type { Picture } from "@/lib/work-view";

export function Standing({
  children,
  cover,
}: {
  children: ReactNode;
  cover: Picture;
}) {
  return (
    <div
      className="garden-someone"
      style={{ "--ratio": cover.width / cover.height } as CSSProperties}
    >
      {children}
    </div>
  );
}

export function Someone({ cover }: { cover?: Picture }) {
  const { clear, editing, pick, picked, show, source, view } = usePage();
  const picture = useRef<HTMLDivElement>(null);
  useEffect(
    () => onGoingBack(() => leaveCover(view.id, picture.current)),
    [view.id],
  );
  const moves = clear && !view.asksAge && cover?.moving;
  const moving = useMoving(moves ? source(moves) : undefined);
  if (!cover) return null;
  return (
    <Standing cover={cover}>
      <ViewTransition {...workCoverTransition(view.id)}>
        <div className="garden-picture" data-card-art="" ref={picture}>
          <ImageZoom
            alt={view.name}
            detailSrc={moving ?? source(cover.url)}
            disabled={view.asksAge}
            revealOnHover
          >
            <PhoneCopy
              url={moving ? undefined : cover.medium && source(cover.medium)}
            >
              {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
              <img
                alt={view.name}
                fetchPriority="high"
                src={moving ?? source(cover.url)}
              />
            </PhoneCopy>
          </ImageZoom>
          {clear || view.asksAge ? null : (
            <Button
              className="absolute top-[38%] left-1/2 z-2 -translate-1/2"
              onClick={show}
            >
              <Eye aria-hidden="true" /> Show picture
            </Button>
          )}
          {moves && !editing ? (
            <PausePictures className="absolute bottom-3 left-3 z-2" />
          ) : null}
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
