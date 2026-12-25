"use client";

import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { toast } from "@/components/ui/toast";
import { correctPostAddress, correctPostByline } from "@/lib/api/posts";
import type { BlogCategory, Post } from "@/lib/api/query";
import { useBlogAddress } from "@/lib/origins";
import { normalizedSlug } from "@/lib/post-link";
import type { Writing } from "./use-draft";

const PICTURES = "image/png,image/jpeg,image/webp,image/gif";

export function PostSettings({
  admin,
  categories,
  post,
  writing,
}: {
  admin: boolean;
  categories: BlogCategory[];
  post: Post;
  writing: Writing;
}) {
  const { change, draft, flush, take } = writing;
  const address = useBlogAddress();
  if (!draft) return null;
  const kinds = categories.filter(
    (one) => !one.retired || one.id === draft.categoryId,
  );

  // these two change what readers see at once, so they are saved on their own
  async function correct(send: () => ReturnType<typeof correctPostAddress>) {
    await flush();
    const { error, value } = await send();
    if (!value) return error ?? "That wasn’t changed. Try again.";
    take(value);
    change({ slug: value.slug });
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-1.5">
        <p className="text-ui font-medium text-ink">Kind</p>
        <Segmented
          aria-label="Kind"
          className="w-full overflow-x-auto"
          onValueChange={(categoryId) => change({ categoryId })}
          options={kinds.map((one) => ({ label: one.label, value: one.id }))}
          value={draft.categoryId}
        />
      </div>
      {post.publishedAt ? (
        <>
          <Fixed
            admin={admin}
            label="Address"
            limit={80}
            onSave={(slug) =>
              correct(() => correctPostAddress(post.id, slug.trim()))
            }
            said="The address changed. The old one still leads here."
            value={post.slug}
          >
            {address}/{post.slug}
            {post.formerAddresses.map((one) => (
              <span className="mt-1 block text-meta text-mute" key={one}>
                Also at {address}/{one}
              </span>
            ))}
          </Fixed>
          <Fixed
            admin={admin}
            label="Name on the post"
            limit={40}
            onSave={(handle) =>
              correct(() =>
                correctPostByline(post.id, handle.trim().replace(/^@/, "")),
              )
            }
            said="The name on the post changed."
            value={post.byline?.handle ?? ""}
          >
            {post.byline?.displayName || `@${post.byline?.handle}`}
          </Fixed>
        </>
      ) : (
        <Field
          hint={
            <span className="[overflow-wrap:anywhere]">
              {address}/
              {normalizedSlug(draft.slug) || post.slug || "from-the-title"}
            </span>
          }
          htmlFor="post-address"
          label="Address"
        >
          <Input
            autoCapitalize="none"
            id="post-address"
            maxLength={80}
            onBlur={() => change({ slug: normalizedSlug(draft.slug) })}
            onChange={(event) => change({ slug: event.target.value })}
            placeholder="Taken from the title"
            spellCheck={false}
            value={draft.slug}
          />
        </Field>
      )}
    </div>
  );
}

function Fixed({
  admin,
  children,
  label,
  limit,
  onSave,
  said,
  value,
}: {
  admin: boolean;
  children: ReactNode;
  label: string;
  limit: number;
  onSave: (next: string) => Promise<string | undefined>;
  said: string;
  value: string;
}) {
  const [next, setNext] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!next?.trim()) return;
    setBusy(true);
    const trouble = await onSave(next);
    setBusy(false);
    setWrong(trouble ?? "");
    if (trouble) return;
    setNext(undefined);
    toast.success(said);
  }

  if (next !== undefined)
    return (
      <form className="grid gap-2.5" onSubmit={save}>
        <Field label={label} trouble={wrong}>
          <Input
            autoCapitalize="none"
            autoFocus
            maxLength={limit}
            onChange={(event) => setNext(event.target.value)}
            spellCheck={false}
            value={next}
          />
        </Field>
        <div className="flex gap-2">
          <Button
            disabled={!next.trim() || next.trim() === value}
            loading={busy}
            size="compact"
            type="submit"
            variant="primary"
          >
            Change
          </Button>
          <Button
            onClick={() => {
              setNext(undefined);
              setWrong("");
            }}
            size="compact"
            variant="ghost"
          >
            Cancel
          </Button>
        </div>
      </form>
    );
  return (
    <div className="grid gap-1">
      <p className="text-ui font-medium text-ink">{label}</p>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 pt-1 text-ui text-ink/80 [overflow-wrap:anywhere]">
          {children}
        </p>
        {admin ? (
          <Button
            aria-label={`Change the ${label.toLowerCase()}`}
            onClick={() => setNext(value)}
            size="compact"
            variant="ghost"
          >
            Change
          </Button>
        ) : null}
      </div>
    </div>
  );
}

// the post as other sites show it when someone shares its link
export function SharedLink({
  post,
  writing,
}: {
  post: Post;
  writing: Writing;
}) {
  const { change, draft, media, upload } = writing;
  const address = useBlogAddress();
  const chooser = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  if (!draft) return null;
  const own = media.find((one) => one.id === draft.linkCardMediaId);
  const shown = own ?? media.find((one) => one.id === draft.header?.mediaId);

  async function add(file?: File) {
    if (!file) return;
    setAdding(true);
    try {
      change({ linkCardMediaId: (await upload("link_card", file)).id });
    } catch (error) {
      toast.error((error as Error).message);
    }
    setAdding(false);
  }

  return (
    <figure className="m-0">
      <div className="overflow-hidden rounded-card bg-fill">
        {shown ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className="aspect-[1.91] h-auto w-full bg-inset object-cover"
            height={shown.height}
            src={shown.url}
            width={shown.width}
          />
        ) : null}
        <div className="grid gap-1 p-4">
          <p className="text-meta text-mute">
            {address.replace(/^https?:[/]{2}|[/]blog$/g, "")}
          </p>
          <p className="line-clamp-2 text-article leading-snug font-semibold text-ink [overflow-wrap:anywhere]">
            {draft.title || post.title || "Untitled"}
          </p>
          {draft.summary ? (
            <p className="line-clamp-2 text-ui leading-normal text-ink/75">
              {draft.summary}
            </p>
          ) : null}
        </div>
      </div>
      <figcaption className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-meta text-mute">
        How a shared link looks
        <span className="flex gap-1">
          <Button
            loading={adding}
            onClick={() => chooser.current?.click()}
            size="compact"
            variant="ghost"
          >
            {shown ? "Use another picture" : "Add a picture"}
          </Button>
          {own ? (
            <Button
              onClick={() => change({ linkCardMediaId: null })}
              size="compact"
              variant="ghost"
            >
              Remove
            </Button>
          ) : null}
        </span>
      </figcaption>
      <input
        accept={PICTURES}
        aria-label="Picture for shared links"
        hidden
        onChange={(event) => {
          void add(event.target.files?.[0]);
          event.target.value = "";
        }}
        ref={chooser}
        type="file"
      />
    </figure>
  );
}
