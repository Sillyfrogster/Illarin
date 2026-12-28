"use client";

import { ImageUp, Mail, Plus, Search, Trash2, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { CropPicture, cropsCleanly } from "@/components/media/CropPicture";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/ui/sortable";
import { FIELD, Group, Pick, Slide } from "@/components/work-page/controls";
import { usePage } from "@/components/work-page/page-context";
import { ShortWriter } from "@/components/work-page/ShortWriter";
import type { ProfilePictureKind } from "@/lib/api/profile";
import { type BrowseWork, fetchWork, fetchWorks } from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import { cn, focusRing } from "@/lib/cn";
import { movedTo } from "@/lib/item-list";
import { themeStyle } from "@/lib/page-theme";
import {
  addLink,
  BIOGRAPHY_LIMIT,
  LINK_LIMIT,
  removeLink,
  writeLink,
} from "@/lib/profile-draft";
import { FEATURED_LIMIT, toggleFeatured } from "@/lib/profile-portfolio";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { readWorkLink } from "@/lib/work-url";
import { LinkMark } from "./Links";
import { useProfile } from "./profile-context";

const RECOMMENDED_LIMIT = 4;
const ACCEPTS = "image/png,image/jpeg,image/webp,image/gif";

const PICTURES = {
  avatar: { aspect: 1, name: "Picture", title: "Frame your picture" },
  banner: { aspect: 3, name: "Banner", title: "Frame your banner" },
} as const;

export function Details() {
  const { draft, failed, profile, write } = useProfile();
  const supports = useAuth().identity.support?.active;
  const { biography, contactEmail, displayName, links, status } = draft;
  return (
    <>
      <Trouble field="look" />
      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-4">
        <PictureField kind="avatar" />
        <PictureField kind="banner" />
      </div>
      {supports ? (
        <p className="text-meta text-mute">A GIF can move, up to 10 MB.</p>
      ) : null}
      <Group name="Name">
        <input
          aria-label="Name"
          autoComplete="nickname"
          className={FIELD}
          maxLength={48}
          onChange={(event) => write({ displayName: event.target.value })}
          placeholder={profile.handle}
          value={displayName}
        />
        <Trouble field="displayName" />
      </Group>
      <Group name="Status">
        <input
          aria-label="Status"
          className={FIELD}
          maxLength={80}
          onChange={(event) => write({ status: event.target.value })}
          placeholder="What you’re working on"
          value={status}
        />
        <Trouble field="status" />
      </Group>
      <Group name="Biography">
        <ShortWriter
          label="Biography"
          onText={(biography) => write({ biography })}
          placeholder="What you make"
          value={biography}
        />
        {biography.length > BIOGRAPHY_LIMIT - 60 ? (
          <p
            className={cn(
              "text-meta",
              biography.length > BIOGRAPHY_LIMIT ? "text-stop" : "text-mute",
            )}
          >
            {biography.length > BIOGRAPHY_LIMIT
              ? `${biography.length - BIOGRAPHY_LIMIT} letters too long to save`
              : `${BIOGRAPHY_LIMIT - biography.length} letters left`}
          </p>
        ) : null}
        <Trouble field="biography" />
      </Group>
      <Group name="Links">
        <Sortable
          ids={links.map((_, index) => String(index))}
          labels={(id) => links[Number(id)]?.label || "link"}
          onMove={(from, to) => write({ links: movedTo(links, from, to) })}
        >
          <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 empty:hidden">
            {links.map((link, index) => (
              <SortableItem
                className="flex items-center gap-1 rounded-(--radius-control) bg-fill py-1.5 pr-1.5"
                id={String(index)}
                // biome-ignore lint/suspicious/noArrayIndexKey: Links carry no id, and the list orders them by position.
                key={index}
              >
                <SortableItemHandle
                  disabled={links.length < 2}
                  label={`Move ${link.label || `link ${index + 1}`}`}
                />
                <LinkMark
                  address={link.address}
                  className="mr-1.5 size-4 shrink-0 text-mute"
                />
                <span className="grid min-w-0 flex-1 grid-cols-1">
                  <input
                    aria-label={`Link ${index + 1} name`}
                    className="min-w-0 rounded-chip bg-transparent px-1 py-1 text-ui font-medium text-ink outline-none placeholder:text-mute focus-visible:ring-2 focus-visible:ring-accent"
                    maxLength={32}
                    onChange={(event) =>
                      write({
                        links: writeLink(
                          links,
                          index,
                          "label",
                          event.target.value,
                        ),
                      })
                    }
                    placeholder="Name, like Ko-fi"
                    value={link.label}
                  />
                  <input
                    aria-label={`Link ${index + 1} address`}
                    className="min-w-0 rounded-chip bg-transparent px-1 py-1 text-meta text-ink/85 outline-none placeholder:text-mute focus-visible:ring-2 focus-visible:ring-accent"
                    inputMode="url"
                    maxLength={300}
                    onChange={(event) =>
                      write({
                        links: writeLink(
                          links,
                          index,
                          "address",
                          event.target.value,
                        ),
                      })
                    }
                    placeholder="https://"
                    value={link.address}
                  />
                </span>
                <Button
                  aria-label={`Remove ${link.label || `link ${index + 1}`}`}
                  onClick={() => write({ links: removeLink(links, index) })}
                  size="icon-compact"
                  variant="ghost"
                >
                  <X aria-hidden="true" />
                </Button>
              </SortableItem>
            ))}
          </ul>
        </Sortable>
        <label className="flex items-center gap-3 rounded-(--radius-control) bg-fill px-3.5 focus-within:ring-2 focus-within:ring-accent">
          <Mail aria-hidden="true" className="size-4 shrink-0 text-mute" />
          <span className="sr-only">Email visitors can write to</span>
          <input
            autoComplete="off"
            className="h-11 min-w-0 flex-1 bg-transparent text-ui text-ink outline-none! placeholder:text-mute"
            maxLength={254}
            onChange={(event) => write({ contactEmail: event.target.value })}
            placeholder="Public email"
            type="email"
            value={contactEmail}
          />
        </label>
        {links.length < LINK_LIMIT ? (
          <Button
            className="w-fit"
            onClick={() => write({ links: addLink(links) })}
            variant="ghost"
          >
            <Plus aria-hidden="true" /> Add a link
          </Button>
        ) : null}
        <Trouble field="links" />
        <Trouble field="contactEmail" />
      </Group>
      {failed.words && !failed.field ? (
        <p className="text-ui text-stop" role="alert">
          {failed.words}
        </p>
      ) : null}
    </>
  );
}

function Trouble({ field }: { field: string }) {
  const { failed } = useProfile();
  if (failed.field !== field) return null;
  return (
    <p className="text-meta text-stop" role="alert">
      {failed.words}
    </p>
  );
}

function PictureField({ kind }: { kind: ProfilePictureKind }) {
  const { busy, picture, profile } = useProfile();
  const { aspect, name, title } = PICTURES[kind];
  const now = profile[kind];
  const what = name.toLowerCase();
  const picker = useRef<HTMLInputElement>(null);
  const [framing, setFraming] = useState<File | null>(null);
  const choose = (file?: File) => {
    if (!file) return;
    if (cropsCleanly(file)) setFraming(file);
    else picture(kind, file);
  };
  return (
    <section className="grid grid-cols-1 content-start gap-3">
      <h3 className="text-ui font-semibold text-ink">{name}</h3>
      <div className="group/picture relative">
        <button
          aria-label={now ? `Change your ${what}` : `Add a ${what}`}
          className={cn(
            "relative grid h-22 w-full cursor-pointer place-items-center overflow-hidden bg-fill text-mute hover:text-ink",
            kind === "avatar" ? "rounded-full" : "rounded-(--radius-control)",
            busy === kind && "opacity-50",
            focusRing,
          )}
          disabled={Boolean(busy)}
          onClick={() => picker.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            choose(event.dataTransfer.files[0]);
          }}
          type="button"
        >
          {now ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="absolute inset-0 size-full object-cover"
              src={now.url}
            />
          ) : (
            <ImageUp aria-hidden="true" className="size-5" />
          )}
        </button>
        {now ? (
          <Button
            aria-label={`Remove your ${what}`}
            className="absolute -top-1.5 -right-1.5 rounded-full shadow-popover"
            disabled={Boolean(busy)}
            onClick={() => picture(kind, null)}
            size="icon-compact"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <input
        accept={ACCEPTS}
        className="hidden"
        onChange={(event) => {
          choose(event.target.files?.[0]);
          event.target.value = "";
        }}
        ref={picker}
        type="file"
      />
      <CropPicture
        aspect={aspect}
        file={framing}
        onCancel={() => setFraming(null)}
        onDone={(file) => {
          setFraming(null);
          picture(kind, file);
        }}
        title={title}
      />
    </section>
  );
}

const NAMES = {
  sidebar: "Card",
  banner: "Wide",
  center: "Centered",
} as const;
type Shown = keyof typeof NAMES;

export function Layouts() {
  const { change, picture, theme } = usePage();
  const layout = theme.layout === "side" ? "sidebar" : theme.layout;
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {(Object.keys(NAMES) as Shown[]).map((one) => (
          <Pick
            key={one}
            label={NAMES[one]}
            on={layout === one}
            onPick={() => change({ layout: one }, "move")}
          >
            <Mini layout={one} />
          </Pick>
        ))}
      </div>
      {layout === "sidebar" ? (
        <Group name="Your card">
          <Segmented
            aria-label="Side"
            className="w-full"
            onValueChange={(side) => change({ flip: side === "flip" }, "move")}
            options={[
              { value: "usual", label: "Left" },
              { value: "flip", label: "Right" },
            ]}
            value={theme.flip ? "flip" : "usual"}
          />
        </Group>
      ) : null}
      <Group name="Banner">
        <Slide
          label="Height"
          onChange={(size) => change({ size })}
          value={theme.size}
        />
        {picture("banner") ? (
          <Slide
            label="Move"
            onChange={(y) => change({ at: { x: 50, y } })}
            value={theme.at?.y ?? 50}
          />
        ) : null}
      </Group>
      {picture("avatar") ? (
        <Group name="Picture">
          <Segmented
            aria-label="Shape"
            className="w-full"
            onValueChange={(shape) => change({ shape }, "move")}
            options={[
              { value: "square", label: "Square" },
              { value: "circle", label: "Circle" },
            ]}
            value={theme.shape === "circle" ? "circle" : "square"}
          />
        </Group>
      ) : null}
    </>
  );
}

const BAR = "h-[3px] rounded-full bg-ink/40";

function Mini({ layout }: { layout: Shown }) {
  const { picture, source, theme } = usePage();
  const { showcase } = useProfile();
  const banner = picture("banner");
  const face = picture("avatar");
  const card = layout === "sidebar";
  const image = (src: string, className: string) => (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img
      alt=""
      className={cn("size-full object-cover object-top", className)}
      src={src}
    />
  );
  return (
    <span
      aria-hidden="true"
      className="flex aspect-square flex-col overflow-hidden rounded-(--radius-control) bg-field"
      style={themeStyle(theme.style)}
    >
      <span className="block h-[34%] shrink-0 bg-accent-wash">
        {banner ? image(source(banner.thumb), "object-[50%_30%]") : null}
      </span>
      <span
        className={cn(
          "flex min-h-0 flex-1 gap-[5px] px-[7px]",
          !card && "flex-col",
          card && theme.flip && "flex-row-reverse",
        )}
      >
        <span
          className={cn(
            "relative -mt-2 flex gap-[4px]",
            card && "h-[86%] w-[42%] flex-col rounded-[3px] bg-plane p-[4px]",
            layout === "center" && "flex-col items-center",
            layout === "banner" && "items-end",
          )}
        >
          <span
            className={cn(
              "block size-[18px] shrink-0 overflow-hidden bg-fill",
              theme.shape === "circle" ? "rounded-full" : "rounded-[3px]",
              card && "-mt-2",
            )}
          >
            {face ? image(source(face.thumb), "") : null}
          </span>
          <span className="h-[5px] w-7 shrink-0 rounded-[1px] bg-ink/85" />
          {card ? (
            <>
              <span className={cn(BAR, "w-full")} />
              <span className={cn(BAR, "w-3/4")} />
            </>
          ) : null}
        </span>
        <span className="mt-[5px] flex h-[46%] min-w-0 flex-1 gap-[2px]">
          {showcase.slice(0, card ? 3 : 4).map((work, at) => (
            <span
              className={cn(
                "min-w-0 overflow-hidden rounded-[2px] bg-fill",
                at ? "flex-1" : "flex-2",
              )}
              key={work.id}
            >
              {work.cover ? image(work.cover.url, "") : null}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

export function Choices() {
  return (
    <>
      <Featured />
      <Recommend />
    </>
  );
}

function Featured() {
  const { all, busy, feature, profile, showcase } = useProfile();
  const [mine, setMine] = useState<BrowseWork[]>(
    () => all?.items.filter((one) => !one.ownerState) ?? [],
  );
  const total = profile.works;
  useEffect(() => {
    if (mine.length >= total) return;
    void fetchWorks({ creator: profile.handle, limit: 48 })
      .then((page) => setMine(page.items.filter((one) => !one.ownerState)))
      .catch(() => {});
  }, [mine.length, profile.handle, total]);
  if (!mine.length) return null;
  const chosen = profile.featured.map((one) => one.id);
  return (
    <Group name={`Shown first, up to ${FEATURED_LIMIT}`}>
      {chosen.length ? null : (
        <p className="text-ui text-mute">
          Until you choose, visitors see your most downloaded works first.
        </p>
      )}
      <div className="grid max-h-72 auto-rows-max grid-cols-4 gap-2 overflow-y-auto p-0.5 [scrollbar-width:thin]">
        {mine.map((work) => {
          const place = chosen.indexOf(work.id);
          const usual =
            !chosen.length && showcase.some((one) => one.id === work.id);
          const full = place < 0 && chosen.length >= FEATURED_LIMIT;
          return (
            <button
              aria-label={workDisplayName(work.name)}
              aria-pressed={place >= 0}
              className={cn(
                "relative aspect-3/4 cursor-pointer overflow-hidden rounded-(--radius-control) bg-inset aria-pressed:ring-2 aria-pressed:ring-accent disabled:cursor-default disabled:opacity-40",
                usual && "ring-1 ring-ink/40",
                focusRing,
              )}
              disabled={full || busy === "featured"}
              key={work.id}
              onClick={() => feature(toggleFeatured(chosen, work.id))}
              title={workDisplayName(work.name)}
              type="button"
            >
              {work.cover ? (
                // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                <img
                  alt=""
                  className="size-full object-cover object-top"
                  loading="lazy"
                  src={work.cover.url}
                />
              ) : (
                <span className="absolute inset-0 grid place-items-center p-1 text-center text-meta leading-tight text-mute">
                  {workDisplayName(work.name).slice(0, 24)}
                </span>
              )}
              {place >= 0 ? (
                <span className="absolute top-1 left-1 grid size-5 place-items-center rounded-full bg-action text-label font-semibold text-on-accent">
                  {place + 1}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </Group>
  );
}

function Recommend() {
  const { busy, draft, profile, recommend, write } = useProfile();
  const [wanted, setWanted] = useState("");
  const [found, setFound] = useState<BrowseWork[]>([]);
  const [searched, setSearched] = useState("");
  const full = profile.recommendationCount >= RECOMMENDED_LIMIT;
  useEffect(() => {
    const query = wanted.trim();
    if (query.length < 2) {
      setFound([]);
      setSearched("");
      return;
    }
    let current = true;
    const wait = setTimeout(async () => {
      const link = readWorkLink(query, location.origin);
      const works = link
        ? await fetchWork(link).then((one) =>
            one ? [one as unknown as BrowseWork] : [],
          )
        : (await fetchWorks({ q: query, limit: 12 })).items;
      if (!current) return;
      setFound(
        works
          .filter(
            (one) =>
              one.creator !== profile.handle &&
              !profile.recommendations.some((other) => other.id === one.id),
          )
          .slice(0, 5),
      );
      setSearched(query);
    }, 250);
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [profile.handle, profile.recommendations, wanted]);
  return (
    <Group name="Recommend other creators’ works">
      {profile.recommendations.length ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
          {profile.recommendations.map((work) => (
            <li className="rounded-(--radius-control) bg-fill" key={work.id}>
              <span className="flex items-center pr-1.5">
                <WorkRow work={work} />
                <Button
                  aria-label={`Remove ${workDisplayName(work.name)}`}
                  disabled={busy === "recommended"}
                  onClick={() => recommend(work.id, false)}
                  size="icon-compact"
                  variant="ghost"
                >
                  <X aria-hidden="true" />
                </Button>
              </span>
              <textarea
                aria-label={`Your review of ${workDisplayName(work.name)}`}
                className="field-sizing-content block min-h-16 w-full resize-none rounded-(--radius-control) bg-transparent px-3 pt-1 pb-3 text-ui text-ink outline-none placeholder:text-mute focus-visible:ring-2 focus-visible:ring-accent"
                maxLength={280}
                onChange={(event) =>
                  write({
                    reviews: {
                      ...draft.reviews,
                      [work.id]: event.target.value,
                    },
                  })
                }
                placeholder="Your review"
                value={draft.reviews[work.id] ?? ""}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <Trouble field="reviews" />
      {full ? (
        <p className="text-ui text-mute">
          Remove one to recommend something else.
        </p>
      ) : (
        <>
          <label className="flex items-center gap-3 rounded-(--radius-control) bg-fill px-3.5 focus-within:ring-2 focus-within:ring-accent">
            <Search aria-hidden="true" className="size-4 shrink-0 text-mute" />
            <span className="sr-only">
              Find a work by name, or paste a link
            </span>
            <input
              className="h-11 min-w-0 flex-1 bg-transparent text-ui text-ink outline-none! placeholder:text-mute"
              onChange={(event) => setWanted(event.target.value)}
              placeholder="Name or link"
              type="search"
              value={wanted}
            />
          </label>
          {found.map((work) => (
            <button
              className={cn(
                "flex cursor-pointer items-center rounded-(--radius-control) pr-3 text-left hover:bg-fill",
                focusRing,
              )}
              disabled={busy === "recommended"}
              key={work.id}
              onClick={() => {
                recommend(work.id, true);
                setWanted("");
              }}
              type="button"
            >
              <WorkRow work={work}>
                <Plus aria-hidden="true" className="size-4 text-mute" />
              </WorkRow>
            </button>
          ))}
          {searched && !found.length ? (
            <p className="text-ui text-mute">Nothing matches.</p>
          ) : null}
        </>
      )}
    </Group>
  );
}

function WorkRow({
  children,
  work,
}: {
  children?: ReactNode;
  work: BrowseWork;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 p-1.5">
      <span className="block h-13 w-10 shrink-0 overflow-hidden rounded-chip bg-inset">
        {work.cover ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className="size-full object-cover object-top"
            src={work.cover.url}
          />
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ui font-medium text-ink">
          {workDisplayName(work.name)}
        </span>
        <span className="block truncate text-meta text-mute">
          {TYPE_LABELS[work.type]}, {work.creator}
        </span>
      </span>
      {children}
    </span>
  );
}
