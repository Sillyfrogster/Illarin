import type { BrowseType } from "@/lib/api/query";
import { TypeMark } from "./TypeMark";

export function BareCover({
  type,
  words,
}: {
  type: BrowseType;
  words?: string;
}) {
  return (
    <span
      aria-hidden={!words}
      className="absolute inset-0 flex bg-inset p-[9%] [container-type:inline-size]"
    >
      {words ? (
        <span className="line-clamp-7 text-[clamp(1rem,10.5cqi,1.75rem)] leading-snug font-medium text-ink/90 [overflow-wrap:anywhere]">
          {words}
        </span>
      ) : (
        <TypeMark
          className="m-auto size-1/4 max-w-10 text-mute/70"
          type={type}
        />
      )}
    </span>
  );
}
