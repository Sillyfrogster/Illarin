import {
  SiBluesky,
  SiDiscord,
  SiGithub,
  SiItchdotio,
  SiKofi,
  SiPatreon,
  SiPixiv,
  SiReddit,
  SiTelegram,
  SiTumblr,
  SiTwitch,
  SiX,
  SiYoutube,
} from "@icons-pack/react-simple-icons";
import { Globe, Mail } from "lucide-react";
import type { ComponentType } from "react";
import type { SaveProfileRequest } from "@/lib/api/shapes";
import { cn, focusRing } from "@/lib/cn";
import { type LinkBrand, linkBrand, linkText } from "@/lib/profile-links";

const MARKS: Record<LinkBrand, ComponentType<{ className?: string }>> = {
  bluesky: SiBluesky,
  discord: SiDiscord,
  github: SiGithub,
  itch: SiItchdotio,
  "ko-fi": SiKofi,
  patreon: SiPatreon,
  pixiv: SiPixiv,
  reddit: SiReddit,
  telegram: SiTelegram,
  tumblr: SiTumblr,
  twitch: SiTwitch,
  x: SiX,
  youtube: SiYoutube,
};

export function LinkMark({
  address,
  className,
}: {
  address: string;
  className?: string;
}) {
  const brand = linkBrand(address);
  const Mark = brand ? MARKS[brand] : Globe;
  return <Mark aria-hidden="true" className={className} />;
}

const LINK = cn(
  "flex min-h-9 items-center gap-2 rounded-chip text-ui font-medium text-ink/85 hover:text-accent",
  focusRing,
);

export function Links({
  profile: { contactEmail, links },
}: {
  profile: Pick<SaveProfileRequest, "contactEmail" | "links">;
}) {
  const named = links.filter((one) => one.address);
  if (!contactEmail && !named.length) return null;
  return (
    <ul className="who-links m-0 flex list-none flex-wrap gap-x-6 gap-y-1 p-0">
      {named.map((link) => (
        <li className="min-w-0" key={link.address}>
          <a
            className={LINK}
            href={link.address}
            rel="nofollow ugc noopener"
            target="_blank"
            title={linkText(link.address)}
          >
            <LinkMark address={link.address} className="size-4 shrink-0" />
            <span className="truncate">
              {link.label || linkText(link.address)}
            </span>
          </a>
        </li>
      ))}
      {contactEmail ? (
        <li className="min-w-0">
          <a className={LINK} href={`mailto:${contactEmail}`}>
            <Mail aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">{contactEmail}</span>
          </a>
        </li>
      ) : null}
    </ul>
  );
}
