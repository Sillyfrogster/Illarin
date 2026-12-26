"use client";

import { Layers, PenLine, Send, Undo2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import {
  Line,
  SendButton,
  SendLine,
  useGet,
} from "@/app/(site)/a/[id]/[[...slug]]/Get";
import { AddToSetup } from "@/components/setup/AddToSetup";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { WorkOwnerMenu } from "@/components/work/WorkOwnerMenu";
import { usePage } from "@/components/work-page/page-context";
import { useAuth } from "@/lib/auth";
import { workHref } from "@/lib/work-url";
import { type Owner, useOwner } from "./owner-context";

const WAITING = {
  draft: { line: "Only you can see this draft", action: "Publish" },
  page: { line: "Visitors can’t see your changes yet", action: "Update page" },
  work: {
    line: "Visitors can’t see your changes yet",
    action: "Publish changes",
  },
} as const;

export const waitingLine = (
  waiting: NonNullable<Owner["waiting"]>,
  work: Owner["work"],
) =>
  work.takedown ? "Staff can’t see your changes yet" : WAITING[waiting].line;

export function PublishButton({ small = false }: { small?: boolean }) {
  const { busy, publish, waiting } = useOwner();
  if (!waiting) return null;
  return (
    <Button
      className="font-semibold"
      disabled={Boolean(busy)}
      loading={busy === "publish"}
      onClick={publish}
      size={small ? "compact" : "default"}
      variant="primary"
    >
      {WAITING[waiting].action}
    </Button>
  );
}

export function OwnerActions({ children }: { children: ReactNode }) {
  const { waiting, work } = useOwner();
  const { link, linkable, target } = useGet();
  if (waiting === "draft")
    return (
      <div data-get="">
        <div className="flex flex-wrap items-center gap-2">
          <PublishButton />
          {target ? (
            <SendButton app={target} variant="secondary" />
          ) : linkable.length ? (
            <Button onClick={link}>
              <Send aria-hidden="true" />
              Send to your app
            </Button>
          ) : null}
          <OwnerTools />
        </div>
        {target ? (
          <SendLine app={target} otherwise={waitingLine(waiting, work)} />
        ) : (
          <Line>{waitingLine(waiting, work)}</Line>
        )}
      </div>
    );
  return (
    <>
      {children}
      {waiting ? (
        <div className="mt-3" data-get="">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <PublishButton small />
            <p className="text-meta text-mute">{waitingLine(waiting, work)}</p>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function OwnerInBar() {
  const { waiting } = useOwner();
  return waiting ? <PublishButton small /> : <EditButton small />;
}

// the server refuses every edit until the owner's email is verified
function EditButton({ small = false }: { small?: boolean }) {
  const { account } = useAuth();
  const { edit, editing } = usePage();
  const { work } = useOwner();
  const size = small ? "compact" : "default";
  if (account && !account.emailVerified)
    return (
      <Button
        render={
          <Link
            href={`/verify-email?returnTo=${encodeURIComponent(workHref(work.id, work.name))}`}
          />
        }
        size={size}
      >
        Verify email
      </Button>
    );
  return (
    <Button disabled={editing} onClick={() => edit(true)} size={size}>
      <PenLine aria-hidden="true" />
      <span>
        Edit<span className={small ? "sr-only" : "max-sm:sr-only"}> page</span>
      </span>
    </Button>
  );
}

export function OwnerTools() {
  const { discard, waiting, work } = useOwner();
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState(false);
  const listed =
    work.lifecycle !== "draft" &&
    work.visibility === "listed" &&
    !work.takedown;
  return (
    <>
      <EditButton />
      <WorkOwnerMenu work={work}>
        {listed ? (
          <DropdownMenuItem onClick={() => setAdding(true)}>
            <Layers aria-hidden="true" /> Add to a setup
          </DropdownMenuItem>
        ) : null}
        {waiting && waiting !== "draft" ? (
          <DropdownMenuItem onClick={() => setAsking(true)}>
            <Undo2 aria-hidden="true" /> Discard changes
          </DropdownMenuItem>
        ) : null}
      </WorkOwnerMenu>
      <AddToSetup onOpenChange={setAdding} open={adding} work={work} />
      <AlertDialog onOpenChange={setAsking} open={asking}>
        <AlertDialogContent>
          <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
          <AlertDialogDescription>
            The page goes back to what visitors see now.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel render={<Button variant="ghost" />}>
              Cancel
            </AlertDialogCancel>
            <Button
              onClick={() => {
                setAsking(false);
                discard();
              }}
              variant="stop"
            >
              Discard changes
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
