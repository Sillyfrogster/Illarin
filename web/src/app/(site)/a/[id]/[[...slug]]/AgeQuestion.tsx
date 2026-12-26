"use client";

import { type MouseEvent, useState } from "react";
import { TALL } from "@/components/account/fields";
import { Wings } from "@/components/brand/Wings";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { glide } from "@/components/work-page/glide";
import { usePage } from "@/components/work-page/page-context";
import type { AgeAnswer } from "@/lib/age";
import { useAnswerAge } from "@/lib/use-answer-age";

// AgeQuestion needs an answer, so Escape and a press outside leave it open
export function AgeQuestion({ typeName }: { typeName: string }) {
  const { show, view } = usePage();
  const { answer } = useAnswerAge();
  const [given, setGiven] = useState<AgeAnswer>();
  const [open, setOpen] = useState(true);
  const [cover] = view.pictures;

  async function yes({ clientX: x, clientY: y }: MouseEvent) {
    setGiven("yes");
    answer("yes");
    if (cover) {
      const uncovered = new Image();
      uncovered.src = cover.url.replace("_blurred/", "/");
      await uncovered.decode().catch(() => {});
    }
    glide(
      "paint",
      () => {
        setOpen(false);
        show();
      },
      { x, y },
    );
  }

  return (
    <>
      <Skeleton className={`${TALL} w-44`} />
      <Dialog open={open}>
        <DialogContent
          className="max-w-100 overflow-visible"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          showCloseButton={false}
        >
          <div className="grid justify-items-center px-6 pb-6 text-center sm:px-8 sm:pb-8">
            <Wings className="-mt-16 h-32 w-auto text-accent" motion="open" />
            <DialogTitle className="mt-6 text-title font-semibold tracking-[-0.03em] text-balance text-ink">
              Are you 18 or older?
            </DialogTitle>
            <DialogDescription className="mt-2 text-ui text-balance text-mute">
              This {typeName} has adult content.
            </DialogDescription>
            <div className="mt-7 grid w-full gap-2">
              <Button
                className={TALL}
                disabled={Boolean(given)}
                loading={given === "yes"}
                onClick={yes}
                variant="primary"
              >
                I&rsquo;m 18 or older
              </Button>
              <Button
                className={TALL}
                disabled={Boolean(given)}
                loading={given === "no"}
                onClick={() => {
                  setGiven("no");
                  answer("no");
                }}
              >
                I&rsquo;m not
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
