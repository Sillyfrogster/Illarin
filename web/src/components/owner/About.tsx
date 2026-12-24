"use client";

import { FileUp, ImageUp, PenLine } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { GitHubReleases } from "@/components/owner/GitHubReleases";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { TagField } from "@/components/ui/tag-field";
import { FIELD, Group } from "@/components/work-page/Customize";
import { cn, focusRing } from "@/lib/cn";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { useOwner } from "./owner-context";

const NAME_LIMIT = 200;
const BLURB_LIMIT = 400;
const TAG_LIMIT = 32;
const PICTURES = "image/png,image/jpeg,image/webp,image/gif";
const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function About() {
  const { hasNotes, words, work, write } = useOwner();
  const { blurb, isNsfw, name, notes, tags } = words;
  return (
    <>
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4">
        <Cover />
        <div className="grid grid-cols-1 content-start gap-6">
          <Group name="Name">
            <textarea
              aria-label="Name"
              className={cn(FIELD, "field-sizing-content resize-none")}
              maxLength={NAME_LIMIT}
              onChange={(event) =>
                write({ name: event.target.value.replace(/\n/g, " ") })
              }
              rows={1}
              value={name}
            />
          </Group>
          <Group name="Adult content">
            {work.adultByStaff ? (
              <p className="text-ui text-mute">
                Illarin staff marked this as adult, so only they can change it.
              </p>
            ) : (
              <Segmented
                aria-label="Adult content"
                className="w-full [&>button]:min-w-0"
                onValueChange={(answer) => write({ isNsfw: answer === "yes" })}
                options={[
                  { value: "no", label: "No" },
                  { value: "yes", label: "Yes" },
                ]}
                value={isNsfw === null ? null : isNsfw ? "yes" : "no"}
              />
            )}
          </Group>
        </div>
      </div>
      <Group name="Short description">
        <textarea
          aria-label="Short description"
          className={cn(FIELD, "min-h-24 field-sizing-content")}
          maxLength={BLURB_LIMIT}
          onChange={(event) => write({ blurb: event.target.value })}
          placeholder="Shown under the name and in Browse"
          value={blurb}
        />
        {blurb.length > BLURB_LIMIT - 60 ? (
          <p className="text-meta text-mute">
            {BLURB_LIMIT - blurb.length} letters left
          </p>
        ) : null}
      </Group>
      <Group name="Tags">
        <TagField
          onAdd={(tag) => {
            const same = tags.some(
              (one) => one.toLowerCase() === tag.toLowerCase(),
            );
            if (!same && tags.length < TAG_LIMIT)
              write({ tags: [...tags, tag] });
            return same || tags.length < TAG_LIMIT;
          }}
          onRemove={(index) =>
            write({ tags: tags.filter((_, at) => at !== index) })
          }
          tags={tags}
        />
      </Group>
      {hasNotes ? (
        <Group name="Your notes">
          <textarea
            aria-label="Your notes"
            className={cn(FIELD, "max-h-96 min-h-28 field-sizing-content")}
            onChange={(event) => write({ notes: event.target.value })}
            placeholder="How to use it, credits, anything visitors should know"
            value={notes}
          />
        </Group>
      ) : null}
      <OwnFile />
      {work.type === "extension" && work.lifecycle === "published" ? (
        <GitHubReleases workId={work.id} />
      ) : null}
    </>
  );
}

function Cover() {
  const { busy, cover, work } = useOwner();
  const picker = useRef<HTMLInputElement>(null);
  const now = work.media.find((one) => one.isCover);
  const saving = busy === "cover";
  return (
    <Group name="Cover">
      <button
        aria-label={now ? "Change the cover" : "Add a cover"}
        className={cn(
          "group/cover relative grid aspect-3/4 w-full cursor-pointer place-items-center overflow-hidden rounded-(--radius-control) bg-fill text-mute hover:text-ink",
          saving && "animate-pulse",
          focusRing,
        )}
        disabled={Boolean(busy)}
        onClick={() => picker.current?.click()}
        type="button"
      >
        {now ? (
          <>
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt=""
              className="absolute inset-0 size-full object-cover object-top"
              src={now.thumbUrl.replace("_blurred/", "/")}
            />
            <span className="absolute inset-x-0 bottom-0 bg-media py-1.5 text-center text-meta font-medium text-on-media">
              Change
            </span>
          </>
        ) : (
          <ImageUp aria-hidden="true" className="size-5" />
        )}
      </button>
      <input
        accept={PICTURES}
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) cover(picked);
        }}
        ref={picker}
        type="file"
      />
    </Group>
  );
}

function OwnFile() {
  const { file, work } = useOwner();
  const picker = useRef<HTMLInputElement>(null);
  const { original } = work;
  const waiting = file.operation?.status === "preview";
  const kind = TYPE_LABELS[work.type];
  return (
    <Group name="File">
      {original ? (
        <p className="text-ui text-mute">
          {original.label}, added {DAY.format(new Date(original.arrivedAt))}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {waiting ? (
          <Button onClick={file.review} variant="primary">
            Review the file you added
          </Button>
        ) : null}
        <Button onClick={() => picker.current?.click()}>
          <FileUp aria-hidden="true" />
          {original ? "Replace file" : "Add a file"}
        </Button>
        <Button asChild>
          <Link href={`${workHref(work.id, work.name)}?edit=contents`}>
            <PenLine aria-hidden="true" /> Edit {kind.toLowerCase()}
          </Link>
        </Button>
      </div>
      <input
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) file.take(picked);
        }}
        ref={picker}
        type="file"
      />
    </Group>
  );
}
