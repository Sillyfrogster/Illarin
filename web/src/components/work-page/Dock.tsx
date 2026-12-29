"use client";

import { type RefObject, useEffect, useRef } from "react";
import { PhoneCopy } from "@/components/media/PhoneCopy";
import { lookCrop } from "@/lib/looks";
import { crop } from "./Art";
import { useMovingPicture, usePage } from "./page-context";

const BAR = 56;
const REST = 40;
const CORNER = 6;

export function Dock({ info }: { info: RefObject<HTMLDivElement | null> }) {
  const { editing, look, picture, source, theme, view } = usePage();
  const own = picture(theme.top) ?? view.pictures[0];
  const shown = look?.picture ?? own;
  const { moving } = useMovingPicture(shown);
  const ghost = useRef<HTMLDivElement>(null);
  const { flip, layout, shape, size, style, zoom } = theme;

  // biome-ignore lint/correctness/useExhaustiveDependencies: The picture is measured again when its place or size changes.
  useEffect(() => {
    const box = ghost.current;
    const top = info.current;
    const art = top?.querySelector<HTMLElement>(".top-art");
    const slot = document.querySelector<HTMLElement>("[data-dock]");
    const bar = slot?.closest<HTMLElement>(".bar");
    if (!box || !top || !art || !slot || !bar) return;
    if (!CSS.supports("animation-timeline", "scroll()")) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let travel = 0;
    const follow = () => {
      const flying = travel > 0 && scrollY > 0;
      const part = flying ? Math.min(1, scrollY / travel) : 0;
      box.dataset.on = String(flying);
      box.parentElement?.style.setProperty("--near", part.toFixed(3));
      art.style.opacity = flying ? "0" : "";
    };
    const measure = () => {
      const fits = top.clientWidth >= 832 && !still.matches;
      bar.dataset.docks = String(fits);
      const from = art.getBoundingClientRect();
      const to = slot.getBoundingClientRect();
      const scale = REST / from.height;
      const x = to.left + (to.width - from.width * scale) / 2;
      travel = fits
        ? top.getBoundingClientRect().bottom + scrollY - BAR * 2
        : 0;
      box.style.width = `${from.width}px`;
      box.style.height = `${from.height}px`;
      box.style.setProperty(
        "--from",
        `translate(${from.left}px, ${from.top + scrollY}px)`,
      );
      box.style.setProperty(
        "--to",
        `translate(${x}px, ${(BAR - REST) / 2}px) scale(${scale})`,
      );
      box.style.setProperty("--rest-corner", `${CORNER / scale}px`);
      box.style.setProperty("--travel", `${Math.max(1, travel)}px`);
      follow();
    };
    measure();
    addEventListener("scroll", follow, { passive: true });
    addEventListener("resize", measure);
    const watch = new ResizeObserver(measure);
    watch.observe(top);
    watch.observe(bar);
    return () => {
      watch.disconnect();
      art.style.opacity = "";
      removeEventListener("scroll", follow);
      removeEventListener("resize", measure);
    };
  }, [editing, flip, info, layout, shape, shown?.id, size, style.frame, zoom]);

  if (!shown || layout !== "side") return null;
  return (
    <div aria-hidden="true" className="bar-follow">
      <div
        className="top-art dock-art"
        data-frame={style.frame}
        data-round={shape === "circle"}
        ref={ghost}
      >
        <div className="top-art-picture" data-card-art="">
          <PhoneCopy
            url={moving ? undefined : shown.medium && source(shown.medium)}
          >
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt=""
              className="size-full object-cover"
              src={moving ?? source(shown.url)}
              style={look ? lookCrop(look) : crop(theme, view)}
            />
          </PhoneCopy>
        </div>
      </div>
    </div>
  );
}
