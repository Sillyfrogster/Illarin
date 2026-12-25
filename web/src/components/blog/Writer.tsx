import Link from "next/link";
import { CreatorPortrait } from "@/components/media/CreatorPortrait";
import { CreatorHover } from "@/components/profile/CreatorCard";
import type { PostByline } from "@/lib/api/query";
import { bylineName, bylineProfilePath } from "@/lib/byline";
import { readableDate } from "@/lib/dates";

export function Writer({ byline, day }: { byline: PostByline; day?: string }) {
  const profile = bylineProfilePath(byline);
  const name = bylineName(byline);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <CreatorPortrait
        className="size-11 rounded-full"
        handle={byline.handle}
        picture={byline.avatar}
        size="sm"
      />
      <div className="min-w-0 leading-snug">
        {profile ? (
          <CreatorHover handle={byline.handle}>
            <Link
              className="block truncate text-ui font-semibold text-ink hover:underline"
              href={profile}
              prefetch={false}
            >
              {name}
            </Link>
          </CreatorHover>
        ) : (
          <span className="block truncate text-ui font-semibold text-ink">
            {name}
          </span>
        )}
        {day ? (
          <time className="text-meta text-mute" dateTime={day}>
            {readableDate(day)}
          </time>
        ) : (
          <span className="text-meta text-mute">Not published yet</span>
        )}
      </div>
    </div>
  );
}
