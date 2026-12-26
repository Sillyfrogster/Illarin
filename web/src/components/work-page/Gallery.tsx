"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { PhoneCopy } from "@/components/media/PhoneCopy";
import { Button } from "@/components/ui/button";
import { ImageZoom } from "@/components/ui/image-zoom";
import { cn, focusRing } from "@/lib/cn";
import type { Picture } from "@/lib/work-view";
import { usePage } from "./page-context";
import { Section } from "./Section";

const ZOOM = "overflow-hidden rounded-(--corner) bg-media";

const NONE: string[] = [];

export function Gallery({
  lead,
  without = NONE,
}: {
  lead?: ReactNode;
  without?: string[];
}) {
  const { theme, view } = usePage();
  const top = theme.top ?? view.pictures[0]?.id;
  const rest = view.pictures.filter(
    (one) => one.id !== top && !without.includes(one.id),
  );
  const pictures = rest.filter((one) => !one.expression);
  const faces = rest.filter((one) => one.expression);
  const track = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState([true, true]);
  const display = theme.display.gallery;
  useEffect(() => {
    const row = track.current;
    if (!row || display !== "row") return;
    const read = () =>
      setEnds([
        row.scrollLeft < 8,
        row.scrollLeft + row.clientWidth > row.scrollWidth - 8,
      ]);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(row);
    row.addEventListener("scroll", read, { passive: true });
    return () => {
      watch.disconnect();
      row.removeEventListener("scroll", read);
    };
  }, [display]);
  const slide = (way: number) =>
    track.current?.scrollBy({
      left: way * track.current.clientWidth * 0.7,
      behavior: "smooth",
    });
  const [seen, setSeen] = useState<boolean>();
  useEffect(() => {
    const row = track.current;
    if (!row || row.getBoundingClientRect().top < innerHeight) return;
    setSeen(false);
    const watch = new IntersectionObserver(
      ([one]) => one.isIntersecting && setSeen(true),
      { rootMargin: "0px 0px -120px 0px" },
    );
    watch.observe(row);
    return () => watch.disconnect();
  }, []);
  if (!rest.length && !lead) return null;
  const main = pictures.length ? pictures : faces;
  const arrows =
    display === "row" && !(ends[0] && ends[1]) ? (
      <div className="flex gap-2 max-sm:hidden">
        <Button
          aria-label="Back"
          className="rounded-full"
          disabled={ends[0]}
          onClick={() => slide(-1)}
          size="icon"
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Button
          aria-label="Forward"
          className="rounded-full"
          disabled={ends[1]}
          onClick={() => slide(1)}
          size="icon"
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    ) : null;
  return (
    <Section action={lead ? null : arrows} id="gallery" title="Gallery">
      {lead}
      {lead && main.length ? (
        <div className="mt-10 mb-4 flex min-h-11 items-center justify-between">
          <h3 className="text-article font-semibold text-ink">More pictures</h3>
          {arrows}
        </div>
      ) : null}
      {!main.length ? null : display === "slides" ? (
        <Slides pictures={main} />
      ) : display === "grid" ? (
        <Grid pictures={main} />
      ) : (
        <section
          className="deal bleed flex snap-x snap-proximity gap-3 overflow-x-auto [scrollbar-width:none]"
          data-seen={seen}
          ref={track}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: A row that scrolls has to take the arrow keys.
          tabIndex={0}
          aria-label="Pictures"
        >
          {main.map((one, index) => (
            <Shot
              className="h-[clamp(15rem,32cqw,28rem)] shrink-0 snap-start"
              key={one.id}
              picture={one}
              style={{ "--n": index } as CSSProperties}
            />
          ))}
        </section>
      )}
      {pictures.length && faces.length ? (
        <>
          <h3 className="mt-10 mb-4 text-article font-semibold text-ink">
            Expressions
          </h3>
          <section
            className="faces bleed flex gap-3 overflow-x-auto [scrollbar-width:none]"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: A row that scrolls has to take the arrow keys.
            tabIndex={0}
            aria-label="Expressions"
          >
            {faces.map((one) => (
              <Shot
                className="h-[clamp(8rem,13cqw,11rem)] shrink-0"
                key={one.id}
                picture={one}
              />
            ))}
          </section>
        </>
      ) : null}
    </Section>
  );
}

function Shot({
  className,
  picture,
  style,
}: {
  className?: string;
  picture: Picture;
  style?: CSSProperties;
}) {
  const { content, source } = usePage();
  const caption = content.captions[picture.id];
  const ratio = picture.width / picture.height;
  return (
    <figure className="m-0 shrink-0" style={style}>
      <ImageZoom
        alt={caption ?? ""}
        className={ZOOM}
        detailSrc={source(picture.url)}
        plain
      >
        <PhoneCopy url={picture.medium && source(picture.medium)}>
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img
            alt={caption ?? ""}
            className={cn("block max-w-none object-cover", className)}
            loading="lazy"
            src={source(picture.url)}
            style={{ aspectRatio: ratio }}
          />
        </PhoneCopy>
      </ImageZoom>
      {caption ? (
        <figcaption className="mt-2.5 w-0 min-w-full truncate text-ui text-mute first-letter:uppercase">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

function Grid({ pictures }: { pictures: Picture[] }) {
  return (
    <div className="flex flex-wrap gap-3 after:grow-[99] after:content-['']">
      {pictures.map((one) => {
        const ratio = one.width / one.height;
        return (
          <Shot
            className="w-full"
            key={one.id}
            picture={one}
            style={{ flex: `${ratio} 1 ${ratio * 16}rem`, minWidth: 0 }}
          />
        );
      })}
    </div>
  );
}

function Slides({ pictures }: { pictures: Picture[] }) {
  const { content, source } = usePage();
  const [at, setAt] = useState(0);
  const now = pictures[Math.min(at, pictures.length - 1)];
  const caption = content.captions[now.id];
  return (
    <div>
      <div className="swap" key={now.id}>
        <ImageZoom
          alt={caption ?? ""}
          className={ZOOM}
          detailSrc={source(now.url)}
          plain
        >
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img
            alt={caption ?? ""}
            className="mx-auto block h-[clamp(16rem,50cqw,38rem)] max-w-full object-contain"
            loading="lazy"
            src={source(now.url)}
          />
        </ImageZoom>
      </div>
      {caption ? (
        <p className="mt-3 text-ui text-mute first-letter:uppercase">
          {caption}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2 overflow-x-auto p-0.5 [scrollbar-width:none]">
        {pictures.map((one, index) => (
          <button
            aria-label={`Picture ${index + 1}`}
            aria-pressed={index === at}
            className={cn(
              "h-20 shrink-0 cursor-pointer overflow-hidden rounded-(--radius-control) opacity-55 hover:opacity-100 aria-pressed:opacity-100 aria-pressed:ring-2 aria-pressed:ring-accent",
              focusRing,
            )}
            key={one.id}
            onClick={() => setAt(index)}
            type="button"
          >
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt=""
              className="h-full max-w-none"
              src={source(one.thumb)}
              style={{ aspectRatio: one.width / one.height }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
