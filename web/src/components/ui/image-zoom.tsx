"use client";

import { Dialog } from "@base-ui/react/dialog";
import { AnimatePresence, motion } from "framer-motion";
import { Expand, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { cn, focusRing } from "@/lib/cn";

const MARGIN = 16;
const GROW = { duration: 0.28, ease: [0.22, 1, 0.36, 1] } as const;

type Growth = {
  from: { clipPath: string; scale: number; x: number; y: number };
  full: { height: number; left: number; top: number; width: number };
};

// where the whole picture stands on the page, and the part of it that shows there
function growthOf(image: HTMLImageElement): Growth {
  const box = image.getBoundingClientRect();
  const { objectFit, objectPosition } = getComputedStyle(image);
  const wide = image.naturalWidth || box.width;
  const high = image.naturalHeight || box.height;
  const pick = objectFit === "cover" ? Math.max : Math.min;
  const here = pick(box.width / wide, box.height / high);
  const [atX = 50, atY = 50] = objectPosition.split(" ").map(Number.parseFloat);
  const x = box.left + ((box.width - wide * here) * atX) / 100;
  const y = box.top + ((box.height - high * here) * atY) / 100;
  const there = Math.min(
    Math.max(1, here),
    (innerWidth - 2 * MARGIN) / wide,
    (innerHeight - 2 * MARGIN) / high,
  );
  const full = {
    height: high * there,
    left: (innerWidth - wide * there) / 2,
    top: (innerHeight - high * there) / 2,
    width: wide * there,
  };
  const scale = here / there;
  const cut = (by: number) => `${Math.max(0, by) / scale}px`;
  const clipPath = `inset(${cut(box.top - y)} ${cut(x + wide * here - box.right)} ${cut(y + high * here - box.bottom)} ${cut(box.left - x)})`;
  return {
    from: { clipPath, scale, x: x - full.left, y: y - full.top },
    full,
  };
}

// grows a picture to fill the window, and a plain one shows its button only to the keyboard
export function ImageZoom({
  alt,
  children,
  className,
  detailSrc,
  disabled = false,
  revealOnHover = false,
  plain = false,
}: {
  alt: string;
  children: ReactNode;
  className?: string;
  detailSrc: string;
  disabled?: boolean;
  revealOnHover?: boolean;
  plain?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const touch = useRef(0);
  const [open, setOpen] = useState(false);
  const [away, setAway] = useState(false);
  const [growth, setGrowth] = useState<Growth | null>(null);

  const change = (next: boolean) => {
    const image = button.current?.querySelector("img");
    if (next) {
      if (!image) return;
      setGrowth(growthOf(image));
      setAway(true);
    }
    setOpen(next);
  };

  if (disabled) return <div className={className}>{children}</div>;
  return (
    <div className={className}>
      <Dialog.Root onOpenChange={change} open={open}>
        <Dialog.Trigger
          aria-label={alt ? `See at full size: ${alt}` : "See at full size"}
          className={cn(
            "group/zoom relative block size-full cursor-zoom-in",
            focusRing,
          )}
          ref={button}
        >
          <span className={cn("contents", away && "[&_img]:invisible")}>
            {children}
          </span>
          <span
            className={cn(
              "pointer-events-none absolute right-3 bottom-3 grid size-control place-items-center rounded-control bg-fill text-ink transition-opacity duration-160 group-hover/zoom:bg-fill-hover motion-reduce:transition-none",
              revealOnHover &&
                "lg:opacity-0 lg:group-hover/zoom:opacity-100 lg:group-focus-visible/zoom:opacity-100",
              plain && "opacity-0 group-focus-visible/zoom:opacity-100",
            )}
          >
            <Expand aria-hidden="true" className="size-4" />
          </span>
        </Dialog.Trigger>
        <AnimatePresence onExitComplete={() => setAway(false)}>
          {open && growth ? (
            <Dialog.Portal keepMounted>
              <Dialog.Backdrop
                className="fixed inset-0 z-90 bg-media/90"
                forceRender
                render={
                  <motion.div
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    initial={{ opacity: 0 }}
                    transition={GROW}
                  />
                }
              />
              <Dialog.Popup
                className="fixed inset-0 z-90 cursor-zoom-out outline-none"
                onClick={() => change(false)}
                onTouchMove={(event) => {
                  const by = event.touches[0].clientY - touch.current;
                  const pinched = (visualViewport?.scale ?? 1) > 1;
                  if (event.touches.length === 1 && !pinched)
                    if (Math.abs(by) > 24) change(false);
                }}
                onTouchStart={(event) => {
                  touch.current = event.touches[0].clientY;
                }}
                onWheel={(event) => {
                  if (!event.ctrlKey) change(false);
                }}
              >
                <Dialog.Title className="sr-only">
                  {alt || "Picture"}
                </Dialog.Title>
                {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
                <motion.img
                  alt={alt}
                  animate={{
                    clipPath: "inset(0px 0px 0px 0px)",
                    scale: 1,
                    x: 0,
                    y: 0,
                  }}
                  className="absolute max-w-none origin-top-left"
                  exit={growth.from}
                  initial={growth.from}
                  src={detailSrc}
                  style={growth.full}
                  transition={GROW}
                />
                <Dialog.Close
                  aria-label="Close the picture"
                  className={cn(
                    "absolute top-4 right-4 grid size-control cursor-zoom-out place-items-center rounded-control bg-media/60 text-over hover:bg-media",
                    focusRing,
                  )}
                >
                  <X aria-hidden="true" className="size-5" />
                </Dialog.Close>
              </Dialog.Popup>
            </Dialog.Portal>
          ) : null}
        </AnimatePresence>
      </Dialog.Root>
    </div>
  );
}
