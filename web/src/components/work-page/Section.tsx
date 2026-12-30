"use client";

import { useInView } from "framer-motion";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Arrive } from "@/components/ui/arrive";
import { cn } from "@/lib/cn";
import { usePage } from "./page-context";

export function Section({
  action,
  children,
  id,
  title,
}: {
  action?: ReactNode;
  children: ReactNode;
  id: string;
  title?: string;
}) {
  const { picture, source, theme } = usePage();
  const band = theme.bands[id];
  const behind = picture(band);
  return (
    <section
      className="section"
      data-band={behind ? "picture" : band ? "color" : undefined}
      id={id}
    >
      {behind ? (
        <span aria-hidden="true" className="absolute inset-0 -z-1 bg-field">
          <span
            className="absolute inset-0 bg-cover bg-center opacity-35"
            style={{ backgroundImage: `url("${source(behind.url)}")` }}
          />
        </span>
      ) : null}
      <Arrive className="box">
        {title ? (
          <header className="mb-7 flex min-h-9 flex-wrap items-center justify-between gap-x-8 gap-y-3">
            <Heading>{title}</Heading>
            {action}
          </header>
        ) : null}
        {children}
      </Arrive>
    </section>
  );
}

export function Deal({
  as: As = "div",
  children,
  className,
  style,
}: {
  as?: "div" | "ul";
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const row = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState<boolean>();
  useLayoutEffect(() => {
    const box = row.current;
    if (!box) return;
    if (box.getBoundingClientRect().top < innerHeight) return;
    setSeen(false);
    const watch = new IntersectionObserver(
      ([one]) => {
        if (!one.isIntersecting) return;
        setSeen(true);
        watch.disconnect();
      },
      { rootMargin: "0px 0px -90px 0px" },
    );
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return (
    <As
      className={cn("deal", className)}
      style={style}
      data-seen={seen}
      ref={(node: HTMLElement | null) => {
        row.current = node;
      }}
    >
      {children}
    </As>
  );
}

// true at once for a part that is on the screen when the page opens
export function useArrived(
  box: RefObject<HTMLElement | null>,
  amount: number,
): boolean {
  const seen = useInView(box, { once: true, amount });
  const [below, setBelow] = useState(false);
  useLayoutEffect(() => {
    const top = box.current?.getBoundingClientRect().top ?? 0;
    setBelow(top > innerHeight);
  }, [box]);
  return seen || !below;
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <h2 className="dress-name text-[calc(clamp(1.5rem,2.4cqw,2rem)*var(--dress-size))] leading-tight tracking-[-0.015em] text-balance text-ink">
      {children}
    </h2>
  );
}

export function More({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className="relative cursor-pointer rounded-chip text-ui after:absolute after:-inset-3 pointer-fine:after:hidden font-semibold text-accent outline-none hover:underline focus-visible:ring-2 focus-visible:ring-accent"
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

// focus scrolls the folded box and leaves it scrolled
export function showFocused(target: Element, unfold: () => void) {
  flushSync(unfold);
  target.scrollIntoView({ block: "center" });
}

export function Fold({
  children,
  height,
}: {
  children: ReactNode;
  height: number;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (inner.current) setLong(inner.current.scrollHeight > height + 90);
  }, [height]);
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Focus inside the text opens it. */}
      <div
        className={cn(
          "overflow-hidden",
          long && !open && "[mask-image:linear-gradient(#000_65%,transparent)]",
        )}
        onFocus={(event) => {
          if (long && !open && event.target.matches(":focus-visible"))
            showFocused(event.target, () => setOpen(true));
        }}
        ref={inner}
        style={open ? undefined : { maxHeight: long ? height : height + 90 }}
      >
        {children}
      </div>
      {long ? (
        <div className="mt-4">
          <More onClick={() => setOpen(!open)}>
            {open ? "Show less" : "Read more"}
          </More>
        </div>
      ) : null}
    </>
  );
}
