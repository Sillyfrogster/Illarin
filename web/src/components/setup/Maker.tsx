import Link from "next/link";
import { CreatorHover } from "@/components/profile/CreatorCard";
import { SupporterName } from "@/components/support/SupporterName";
import { supporter } from "@/lib/support";

export function Maker({ handle }: { handle: string }) {
  return (
    <CreatorHover handle={handle}>
      <Link
        className="font-semibold text-current hover:underline"
        href={`/@${handle}`}
        prefetch={false}
      >
        <SupporterName still style={supporter(handle)?.name}>
          {handle}
        </SupporterName>
      </Link>
    </CreatorHover>
  );
}
