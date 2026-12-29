"use client";

import { SiDiscord } from "@icons-pack/react-simple-icons";
import { Flower2, HardDrive, ImagePlay, SwatchBook } from "lucide-react";
import { useEffect, useState } from "react";
import { CreatorCard } from "@/components/profile/CreatorCard";
import type { Profile } from "@/lib/api/query";
import type { NameStyle, SiteColor } from "@/lib/api/shapes";
import { useAuth } from "@/lib/auth";
import { cn, focusRing } from "@/lib/cn";
import { showColor } from "@/lib/site-color";
import { AGES, STYLE_SLOTS } from "@/lib/support";
import { ColorChoice, NameChoice } from "./Choices";
import { SupportButterfly } from "./SupportButterfly";

const ALSO = [
  {
    icon: ImagePlay,
    name: "GIF support",
    note: "Profile picture, banner and covers",
  },
  { icon: Flower2, name: "Garden", note: "A page theme for your works" },
  {
    icon: SwatchBook,
    name: `${STYLE_SLOTS.supporter} saved styles`,
    note: `Instead of ${STYLE_SLOTS.free}`,
  },
  { icon: HardDrive, name: "5 GB of space", note: "Instead of 1 GB" },
  {
    icon: SiDiscord,
    name: "Discord role",
    note: "Connect Discord in Settings to get it",
  },
];

const EXAMPLE: Profile = {
  biography:
    "Your biography goes here, above the covers of the works you’ve published.",
  contactEmail: "",
  displayName: "Your name",
  featured: [],
  followers: 128,
  handle: "yourname",
  id: "",
  isOwner: false,
  links: [],
  look: {},
  recentVersions: [],
  recommendationCount: 0,
  recommendations: [],
  restricted: false,
  reviews: {},
  status: "",
  tint: "",
  works: 12,
};

export function Benefits() {
  const { account, identity } = useAuth();
  const [months, setMonths] = useState<number>(12);
  const [name, setName] = useState<NameStyle>("dusk");
  const [tried, setTried] = useState<SiteColor>();
  const own = identity.siteColor;
  useEffect(() => {
    if (!tried) return;
    showColor(tried);
    return () => showColor(own);
  }, [own, tried]);

  return (
    <>
      <div className="support-ages">
        {AGES.map((age) => (
          <button
            aria-pressed={months === age.months}
            className={cn("support-age", focusRing)}
            key={age.months}
            onClick={() => setMonths(age.months)}
            type="button"
          >
            <SupportButterfly
              className="w-full"
              months={age.months}
              size="large"
            />
            <span className="mt-3 block text-ui font-medium sm:text-article">
              {age.label}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-12 grid items-center gap-x-16 gap-y-12 lg:mt-16 lg:grid-cols-2">
        <div
          className="w-[21.5rem] max-w-full justify-self-center overflow-hidden rounded-card bg-plane shadow-card"
          inert
        >
          <CreatorCard
            example={!account}
            handle={account?.handle ?? EXAMPLE.handle}
            key={`${account?.handle} ${months}`}
            start={account ? undefined : EXAMPLE}
            wears={{ months, nameStyle: name }}
          />
        </div>
        <div className="grid gap-9">
          <div className="grid gap-3.5">
            <h3 className="text-article font-semibold text-ink">Your name</h3>
            <NameChoice onChange={setName} value={name} />
          </div>
          <div className="grid gap-3.5">
            <h3 className="text-article font-semibold text-ink">
              Illarin’s color, seen only by you
            </h3>
            <ColorChoice onChange={setTried} value={tried ?? own ?? "violet"} />
          </div>
        </div>
      </div>

      <ul className="m-0 mt-16 grid list-none grid-cols-2 gap-x-6 gap-y-8 p-0 lg:grid-cols-5 [&>li:last-child:nth-child(odd)]:max-lg:col-span-2">
        {ALSO.map(({ icon: Icon, name: title, note }) => (
          <li
            className="grid content-start justify-items-center text-center"
            key={title}
          >
            <Icon aria-hidden="true" className="size-6 text-accent" />
            <p className="mt-3 text-article font-semibold text-ink">{title}</p>
            <p className="text-ui text-mute">{note}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
