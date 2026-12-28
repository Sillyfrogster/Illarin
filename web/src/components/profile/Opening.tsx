"use client";

import { ChartNoAxesColumn, ShieldOff } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Wings } from "@/components/brand/Wings";
import { CreatorPortrait } from "@/components/media/CreatorPortrait";
import { PausePictures } from "@/components/media/PausePictures";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import { SupporterName } from "@/components/support/SupporterName";
import { RichText } from "@/components/ui/RichText";
import { usePage } from "@/components/work-page/page-context";
import { Fold } from "@/components/work-page/Section";
import { EditName, type TopParts } from "@/components/work-page/Top";
import { useAuth } from "@/lib/auth";
import { cn, focusRing } from "@/lib/cn";
import { useMoving } from "@/lib/moving";
import { Desk } from "./Desk";
import { Links } from "./Links";
import { Numbers } from "./Numbers";
import { useProfile } from "./profile-context";
import { Recommendations } from "./Recommended";
import { Blank, Showcase } from "./Showcase";

const COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const count = (many: number, one: string) =>
  `${COMPACT.format(many)} ${one}${many === 1 ? "" : "s"}`;

export function Opening({ actions, children, closing, info }: TopParts) {
  const { editing, theme } = usePage();
  const { profile } = useProfile();
  const desk = profile.isOwner && !editing ? <Desk /> : null;
  const beside = theme.layout === "sidebar" || theme.layout === "side";
  const recommends =
    beside &&
    !profile.restricted &&
    profile.recommendations.length > 0 &&
    !theme.hidden.includes("recommended");
  return (
    <div
      className="who"
      data-flip={theme.flip}
      data-layout={beside ? "card" : theme.layout}
      style={{ "--size": theme.size / 100 } as CSSProperties}
    >
      <Banner />
      <div className="who-body" ref={info}>
        <div className="who-side">
          <Who>{actions}</Who>
          {recommends ? (
            <section className="who-recs" id="recommended">
              <h2 className="dress-name mb-4 text-[calc(1.25rem*var(--dress-size))] leading-tight text-ink">
                Recommends
              </h2>
              <Recommendations />
            </section>
          ) : null}
        </div>
        <div className="who-main">
          <Show />
          {desk}
          {children}
          {profile.isOwner && !editing && profile.works > 0 ? (
            <Numbers />
          ) : null}
          {closing}
        </div>
      </div>
    </div>
  );
}

function Show() {
  const { editing } = usePage();
  const { profile, showcase } = useProfile();
  if (profile.restricted || (!showcase.length && !profile.isOwner)) return null;
  return (
    <div
      className="who-show glides"
      data-n={showcase.length || 4}
      inert={editing}
      style={{ "--part": "who-show" } as CSSProperties}
    >
      {showcase.length ? <Showcase /> : <Blank />}
    </div>
  );
}

function Banner() {
  const { editing, pick, picked, picture, source, theme } = usePage();
  const banner = picture("banner");
  const moving = useMoving(banner?.moving);
  const moves = banner?.moving || picture("avatar")?.moving;
  return (
    <div
      className="who-banner glides"
      data-picture={Boolean(banner)}
      data-words={false}
      style={{ "--part": "who-banner" } as CSSProperties}
    >
      {banner ? (
        // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
        <img
          alt=""
          className="creator-banner size-full object-cover"
          src={moving ?? source(banner.url)}
          style={{ objectPosition: `50% ${theme.at?.y ?? 50}%` }}
        />
      ) : (
        <Wings className="who-wings text-accent/20" motion="open" />
      )}
      {editing ? (
        <button
          aria-label="Edit the banner"
          aria-pressed={picked === "top"}
          className="hold absolute inset-0 cursor-pointer"
          onClick={() => pick("top")}
          type="button"
        />
      ) : moves ? (
        <PausePictures className="absolute top-3 right-3" />
      ) : null}
    </div>
  );
}

function Who({ children }: { children: ReactNode }) {
  const { editing, theme } = usePage();
  const { all, profile } = useProfile();
  const { account } = useAuth();
  const status = profile.status.trim();
  const supports = profile.support;
  const whole = all && !all.nextCursor;
  const downloads = whole
    ? all.items
        .filter((one) => !one.ownerState)
        .reduce((sum, one) => sum + one.downloadCount, 0)
    : 0;
  const biography = profile.restricted ? "" : profile.biography.trim();
  return (
    <div
      className="who-card top-words glides"
      style={{ "--part": "top-words" } as CSSProperties}
    >
      <div
        className="who-face"
        data-frame={theme.style.frame}
        data-shape={theme.shape === "circle" ? "circle" : "square"}
      >
        <CreatorPortrait
          className="size-full ring-(length:--ring) ring-(--ground)"
          handle={profile.handle}
          picture={profile.restricted ? undefined : profile.avatar}
          priority
          size="sm"
        />
        {supports ? (
          <SupportButterfly
            className="support-perch"
            months={supports.months}
          />
        ) : null}
        {status && !profile.restricted ? (
          <p className="who-status">{status}</p>
        ) : null}
      </div>
      <div className="who-acts top-acts">{children}</div>
      <div className="who-name relative">
        <h1
          className="dress-name text-ink [overflow-wrap:anywhere]"
          style={{ "--grow": theme.titleSize / 100 } as CSSProperties}
        >
          <SupporterName style={supports?.nameStyle}>
            {profile.displayName.trim() || profile.handle}
          </SupporterName>
        </h1>
        <p className="mt-1 text-ui text-mute [overflow-wrap:anywhere]">
          @{profile.handle}
        </p>
        <p className="mt-1 text-ui text-ink/85 empty:hidden">
          {[
            profile.works && count(profile.works, "work"),
            downloads && count(downloads, "download"),
            profile.followers && count(profile.followers, "follower"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {profile.isOwner && profile.works > 0 && !editing ? (
          <a
            className={cn(
              "mt-1 inline-flex items-center gap-1.5 rounded-chip text-ui font-medium text-accent hover:underline",
              focusRing,
            )}
            href="#numbers"
          >
            <ChartNoAxesColumn aria-hidden="true" className="size-4" />
            See them by day
          </a>
        ) : null}
        {editing ? <EditName /> : null}
      </div>
      {profile.isOwner && account && !account.emailVerified ? (
        <p className="who-line text-ui text-mute">
          You can customize your profile once your email is verified.
        </p>
      ) : null}
      {profile.restricted ? (
        <p className="who-line flex max-w-[34rem] items-start gap-2.5 text-ui text-mute">
          <ShieldOff
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-stop"
          />
          Illarin has hidden this creator’s picture, biography and links.
        </p>
      ) : null}
      {biography ? (
        <div className="who-line max-w-[42rem] text-ink/90">
          <Fold height={260}>
            <RichText
              className="text-article leading-[1.6] text-pretty [overflow-wrap:anywhere]"
              text={biography}
            />
          </Fold>
        </div>
      ) : null}
      {profile.works || profile.isOwner ? null : (
        <p className="who-line text-ui text-mute">Nothing published yet.</p>
      )}
      {profile.restricted ? null : (
        <div className="who-line empty:hidden">
          <Links profile={profile} />
        </div>
      )}
    </div>
  );
}
