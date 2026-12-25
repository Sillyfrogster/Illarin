import { BareCover } from "@/components/browse/BareCover";
import type { Notification } from "@/lib/api/notifications";
import type { BrowseType } from "@/lib/api/query";
import { cn } from "@/lib/cn";

export function Cover({
  className,
  work,
}: {
  className?: string;
  work: Notification["work"];
}) {
  return (
    <span
      className={cn(
        "relative block aspect-3/4 overflow-hidden rounded-control bg-inset",
        className,
      )}
    >
      {work?.cover ? (
        // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
        <img
          alt=""
          className="size-full object-cover object-top"
          src={work.cover}
        />
      ) : work ? (
        <BareCover type={work.type as BrowseType} />
      ) : null}
    </span>
  );
}
