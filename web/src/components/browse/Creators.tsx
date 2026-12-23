import Link from "next/link";
import { CreatorPortrait } from "@/components/media/CreatorPortrait";
import { CreatorHover } from "@/components/profile/CreatorCard";
import type { SuggestedCreator } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";

export function Creators({
  className,
  creators,
}: {
  className?: string;
  creators: SuggestedCreator[];
}) {
  return (
    <ul
      className={cn(
        "m-0 grid list-none grid-cols-2 gap-x-4 gap-y-5 p-0 sm:flex sm:flex-wrap sm:gap-x-9",
        className,
      )}
    >
      {creators.map(({ avatarUrl, displayName, handle, works }) => (
        <li key={handle}>
          <CreatorHover handle={handle}>
            <Link
              className={cn(
                "group/creator flex items-center gap-3.5 rounded-control",
                focusRing,
              )}
              href={`/@${handle}`}
              prefetch={false}
            >
              <CreatorPortrait
                className="size-14"
                handle={handle}
                picture={
                  avatarUrl
                    ? { url: avatarUrl, height: 56, width: 56 }
                    : undefined
                }
                size="sm"
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-article leading-snug font-semibold text-ink group-hover/creator:text-accent">
                  {displayName || handle}
                </span>
                <span className="text-meta text-mute">
                  {works === 1 ? "1 work" : `${works} works`}
                </span>
              </span>
            </Link>
          </CreatorHover>
        </li>
      ))}
    </ul>
  );
}
