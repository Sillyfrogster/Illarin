import Link from "next/link";
import { CreatorHover } from "@/components/profile/CreatorCard";
import { SupporterName } from "@/components/support/SupporterName";
import type { NameStyle } from "@/lib/api/shapes";

export function Maker({
  handle,
  style,
}: {
  handle: string;
  style?: NameStyle;
}) {
  return (
    <CreatorHover handle={handle}>
      <Link
        className="font-semibold text-current hover:underline"
        href={`/@${handle}`}
        prefetch={false}
      >
        <SupporterName still style={style}>
          {handle}
        </SupporterName>
      </Link>
    </CreatorHover>
  );
}
