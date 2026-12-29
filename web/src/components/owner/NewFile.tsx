"use client";

import { FileUp, ImageUp } from "lucide-react";
import { createPortal } from "react-dom";
import { MakePublicConfirmation } from "@/app/(site)/a/[id]/[[...slug]]/MakePublicConfirmation";
import { ChangeList } from "@/components/changes/ChangeList";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { isFrozen } from "@/lib/takedown";
import { useDroppedFiles } from "@/lib/use-dropped-files";
import { useOwner } from "./owner-context";
import { ReplacementWarnings } from "./ReplacementWarnings";

// takes a file dropped on the page, then shows what it would change before it replaces anything
export function NewFile() {
  const { cover, file, work } = useOwner();
  const card = work.type === "character";
  const over = useDroppedFiles(!isFrozen(work) && !file.open, (files, drop) => {
    const [first] = files;
    if (!first) return;
    const picture = first.type.startsWith("image/");
    const right = drop.clientX > innerWidth / 2;
    if (picture && (!card || right)) cover(first);
    else file.take(first);
  });
  const picture = over?.[0]?.startsWith("image/");
  return (
    <>
      {over
        ? createPortal(
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 z-95 flex animate-fade gap-4 bg-scrim p-4 sm:p-6"
            >
              {picture && !card ? null : (
                <Target Icon={FileUp} name="Replace the file" />
              )}
              {picture ? (
                <Target Icon={ImageUp} name="Use as the cover" />
              ) : null}
            </div>,
            document.body,
          )
        : null}
      {file.open ? <Review /> : null}
    </>
  );
}

function Target({ Icon, name }: { Icon: typeof FileUp; name: string }) {
  return (
    <div className="grid flex-1 place-content-center justify-items-center gap-3 rounded-card bg-plane text-section font-semibold text-ink ring-2 ring-accent">
      <Icon className="size-7 text-accent" />
      {name}
    </div>
  );
}

function Review() {
  const { file, named } = useOwner();
  const { decisions, exposed, operation } = file;
  const preview = operation?.status === "preview" ? operation.preview : null;
  const failed =
    operation?.status === "failed" ? operation.failure?.message : undefined;
  const reading = !preview && !failed && !file.trouble;
  const sending = reading && !operation && file.sent < 1;
  const undecided = preview?.unrepresentable ?? [];
  const same = preview?.groups.length === 0;
  return (
    <Dialog onOpenChange={(open) => !open && file.close()} open>
      <DialogContent className="max-w-xl">
        <div className="px-6 pt-6 pr-14 sm:px-8 sm:pt-8">
          <DialogTitle className="text-title font-semibold">
            {preview
              ? same
                ? "Nothing in this file is new"
                : "What this file changes"
              : failed || file.trouble
                ? "This file can't be used"
                : sending
                  ? "Sending your file"
                  : "Reading your file"}
          </DialogTitle>
          {file.name || preview ? (
            <p className="mt-1 text-ui wrap-anywhere text-mute">
              {[
                file.name,
                preview?.format,
                sending && `${Math.floor(file.sent * 100)}% sent`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}
        </div>
        <div className="grid min-h-0 grid-cols-1 gap-6 overflow-y-auto px-6 py-6 sm:px-8">
          {reading ? (
            <span className="relative block h-1 overflow-hidden rounded-full bg-fill">
              {sending ? (
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-accent"
                  style={{ width: `${file.sent * 100}%` }}
                />
              ) : (
                <span className="absolute inset-y-0 w-2/5 animate-sweep rounded-full bg-accent" />
              )}
            </span>
          ) : null}
          {failed || file.trouble ? (
            <p className="text-ui text-stop" role="alert">
              {failed || file.trouble}
            </p>
          ) : null}
          {preview ? (
            <>
              <ReplacementWarnings preview={preview} />
              {same ? null : <ChangeList groups={preview.groups} />}
              {undecided.map((role) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-3"
                  key={role}
                >
                  <p className="text-ui text-ink" id={`keep-${role}`}>
                    {named[role]}
                    <span className="block text-meta text-mute">
                      This kind of file has no room for it
                    </span>
                  </p>
                  <Segmented
                    aria-labelledby={`keep-${role}`}
                    onValueChange={(answer) => file.decide(role, answer)}
                    options={[
                      { value: "keep", label: "Keep" },
                      { value: "remove", label: "Remove" },
                    ]}
                    value={decisions[role] ?? null}
                  />
                </div>
              ))}
            </>
          ) : null}
        </div>
        <div className="flex items-center justify-end gap-2 px-6 pb-6 sm:px-8 sm:pb-8">
          {preview ? (
            <Button disabled={file.busy} onClick={file.discard} variant="ghost">
              Keep the old file
            </Button>
          ) : null}
          {preview && !same ? (
            <Button
              disabled={undecided.some((role) => !decisions[role])}
              loading={file.busy}
              onClick={() => file.apply()}
              variant="primary"
            >
              Use this file
            </Button>
          ) : null}
          {preview ? null : (
            <Button onClick={file.close} variant="ghost">
              Close
            </Button>
          )}
        </div>
      </DialogContent>
      {exposed ? (
        <MakePublicConfirmation
          keepsAPrivatePrompt={(preview?.privatePrompts ?? 0) > 0}
          onKeepPrivate={file.keepPrivate}
          onMakePublic={() => file.apply(true)}
          pending={file.busy}
          prompts={exposed}
          replacement
        />
      ) : null}
    </Dialog>
  );
}
