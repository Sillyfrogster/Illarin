"use client";

import { cn } from "@/lib/cn";
import { LETTERINGS } from "@/lib/dress";
import { type Layout, type Style, themeStyle } from "@/lib/page-theme";
import { usePage } from "./page-context";

export function Mini({
  flip,
  layout,
  style,
}: {
  flip: boolean;
  layout: Layout;
  style: Partial<Style>;
}) {
  const { picture, source, theme, view } = usePage();
  const top = picture(theme.top) ?? view.pictures[0];
  const back = picture(style.backdrop);
  const boxed = style.boxes && style.boxes !== "none";
  const font = LETTERINGS[style.font ?? "plain"];
  const across = layout === "banner";
  const image = (className: string, from = top) =>
    from ? (
      // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
      <img
        alt=""
        className={cn("absolute object-cover object-[50%_20%]", className)}
        src={source(from.thumb)}
      />
    ) : null;
  const set = {
    side: cn("top-[14%] h-[58%] w-[25%]", flip ? "left-[7%]" : "right-[7%]"),
    sidebar: cn("top-[12%] h-[52%] w-[24%]", flip ? "left-[7%]" : "right-[7%]"),
    center: "top-[9%] left-[39%] h-[44%] w-[22%]",
    banner: "inset-x-0 top-0 h-[42%] w-full",
  }[layout];
  const words = {
    side: cn("top-[20%] w-[52%]", flip ? "left-[38%]" : "left-[7%]"),
    sidebar: cn("top-[14%] w-[54%]", flip ? "left-[37%]" : "left-[7%]"),
    center: "inset-x-[14%] top-[58%] items-center text-center",
    banner: "bottom-[12%] left-[7%] w-[60%]",
  }[layout];
  return (
    <span
      aria-hidden="true"
      className="relative block aspect-[16/10] overflow-hidden rounded-(--radius-control) bg-field"
      style={themeStyle(style)}
    >
      {back ? image("inset-0 size-full opacity-45", back) : null}
      {image(
        cn(
          set,
          !across &&
            {
              none: "rounded-[3px]",
              line: "border border-ink/50 p-[2px]",
              double: "border-[3px] border-double border-accent",
              mat: "border-[3px] border-b-[9px] border-[#f6f3ec]",
              thick: "border-[3px] border-action",
            }[style.frame ?? "none"],
        ),
      )}
      {layout === "sidebar" ? (
        <span
          className={cn(
            "absolute top-[70%] h-2 w-[24%] rounded-[2px] bg-action",
            flip ? "left-[7%]" : "right-[7%]",
          )}
        />
      ) : null}
      <span
        className={cn(
          "absolute flex flex-col gap-[5px]",
          words,
          boxed && "-m-1.5 rounded-[3px] bg-plane/90 p-1.5",
        )}
      >
        <span
          className="max-w-full truncate text-[0.8125rem] leading-tight text-ink"
          style={{ fontFamily: font.family, fontWeight: font.weight }}
        >
          {view.name}
        </span>
        <span className="h-[3px] w-4/5 rounded-full bg-ink/40" />
        {layout === "sidebar" ? (
          <>
            <span className="mt-1.5 h-[3px] w-full rounded-full bg-ink/20" />
            <span className="h-[3px] w-full rounded-full bg-ink/20" />
            <span className="h-[3px] w-3/5 rounded-full bg-ink/20" />
          </>
        ) : (
          <span className="mt-0.5 h-2 w-7 rounded-[2px] bg-action" />
        )}
      </span>
    </span>
  );
}
