"use client";

import {
  ExternalLink,
  EyeOff,
  Link2,
  MoreHorizontal,
  PencilLine,
  Settings2,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { deletePost, recoverPost, unpublishPost } from "@/lib/api/posts";
import type { Post } from "@/lib/api/query";
import { postPath } from "@/lib/blog-paths";
import { useOrigins } from "@/lib/origins";
import { UNPUBLISHED_MESSAGE } from "@/lib/post-unpublishing";

const LONGEST = 500;

export function PostMenu({
  editing = false,
  onChanged,
  onSettings,
  post,
  ready = async () => post.version,
}: {
  editing?: boolean;
  onChanged: (post: Post) => void;
  onSettings?: () => void;
  post: Post;
  // saves what is still on the page and answers the version to act on
  ready?: () => Promise<number | undefined>;
}) {
  const { site } = useOrigins();
  const [asking, setAsking] = useState(false);
  const isLive = post.status === "published";
  const link = postPath(post.slug);

  async function remove() {
    const version = await ready();
    if (version === undefined)
      return toast.error("Your last changes aren’t saved yet. Try again.");
    const { error, value } = await deletePost(post.id, version);
    if (!value) return toast.error(error ?? "The post wasn’t deleted.");
    onChanged(value);
    toast(isLive ? "The post is off the blog and deleted." : "Post deleted.", {
      action: {
        label: "Undo",
        onClick: async () => {
          const back = await recoverPost(value.id, value.version);
          if (back.value) onChanged(back.value);
          else toast.error(back.error ?? "The post wasn’t restored.");
        },
      },
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label={`More for ${post.title || "this post"}`}
            size="icon"
            variant="ghost"
          >
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {editing ? null : (
            <DropdownMenuItem asChild>
              <Link href={`/posts/${post.id}`}>
                <PencilLine aria-hidden="true" />
                Edit
              </Link>
            </DropdownMenuItem>
          )}
          {onSettings ? (
            <DropdownMenuItem onSelect={onSettings}>
              <Settings2 aria-hidden="true" />
              Kind, address and link
            </DropdownMenuItem>
          ) : null}
          {isLive ? (
            <>
              <DropdownMenuItem asChild>
                <Link href={link}>
                  <ExternalLink aria-hidden="true" />
                  Open on the blog
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={async () => {
                  await navigator.clipboard.writeText(new URL(link, site).href);
                  toast.success("Link copied.");
                }}
              >
                <Link2 aria-hidden="true" />
                Copy link
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setAsking(true)}>
                <EyeOff aria-hidden="true" />
                Unpublish
              </DropdownMenuItem>
            </>
          ) : null}
          <DropdownMenuItem
            className="text-stop"
            onSelect={() => void remove()}
          >
            <Trash2 aria-hidden="true" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {asking ? (
        <Unpublish
          onClose={() => setAsking(false)}
          onDone={onChanged}
          post={post}
          ready={ready}
        />
      ) : null}
    </>
  );
}

function Unpublish({
  onClose,
  onDone,
  post,
  ready,
}: {
  onClose: () => void;
  onDone: (post: Post) => void;
  post: Post;
  ready: () => Promise<number | undefined>;
}) {
  const [shown, setShown] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");

  async function commit() {
    setBusy(true);
    const version = await ready();
    const { error, value } =
      version === undefined
        ? { error: "Your last changes aren’t saved yet. Try again." }
        : await unpublishPost(post.id, version, note.trim(), shown.trim());
    setBusy(false);
    if (!value) return setTrouble(error ?? "The post is still on the blog.");
    onClose();
    onDone(value);
    toast("The post is off the blog. You can publish it again.");
  }

  return (
    <Dialog onOpenChange={(open) => !open && !busy && onClose()} open>
      <DialogContent className="max-w-[30rem] overflow-y-auto p-6">
        <DialogTitle className="pr-10 text-section font-semibold tracking-[-0.02em]">
          Unpublish this post?
        </DialogTitle>
        <DialogDescription className="mt-1.5 text-ui text-mute">
          It leaves the blog, and its address says so. Nothing is deleted.
        </DialogDescription>
        <div className="mt-5 grid gap-4">
          <Field
            hint={`Shown under “${UNPUBLISHED_MESSAGE}” You can leave it empty.`}
            label="Why, for readers"
          >
            <Textarea
              maxLength={LONGEST}
              onChange={(event) => setShown(event.target.value)}
              rows={2}
              value={shown}
            />
          </Field>
          <Field
            hint="Only you and the admins see this. You can leave it empty."
            label="Private note"
          >
            <Textarea
              maxLength={LONGEST}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              value={note}
            />
          </Field>
        </div>
        {trouble ? (
          <p className="mt-4 text-ui text-stop" role="alert">
            {trouble}
          </p>
        ) : null}
        <div className="mt-6 flex justify-end gap-2.5">
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void commit()} variant="stop">
            Unpublish
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
