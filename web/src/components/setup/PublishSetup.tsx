"use client";

import { useRef, useState } from "react";
import { type Place, PlaceChoice } from "@/components/owner/PlaceChoice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { InputCopy } from "@/components/ui/input-copy";
import { toast } from "@/components/ui/toast";
import { LEAST_WORKS, setupHref } from "@/lib/setups";
import { SetupWings } from "./SetupWings";
import { useSetup } from "./setup-context";

// stays on the page with nothing to publish, so its last words aren't taken away with the button
export function PublishSetup({
  shown,
  small = false,
}: {
  shown: boolean;
  small?: boolean;
}) {
  const { act, busy, edit, editing, setup } = useSetup();
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  const [place, setPlace] = useState<Place>("listed");
  const first = useRef(setup.place === "draft");
  const ready = setup.name.trim() && setup.items.length >= LEAST_WORKS;
  const close = () => {
    setAsking(false);
    if (done && editing) edit(false);
    setDone(false);
  };
  return (
    <>
      {shown ? (
        <Button
          className="font-semibold"
          disabled={!ready}
          loading={busy && !asking}
          onClick={async () => {
            first.current = setup.place === "draft";
            if (first.current) return setAsking(true);
            if (await act({ act: "publish" }))
              toast.success("Your changes are published");
          }}
          size={small ? "compact" : "default"}
          variant="primary"
        >
          {setup.place === "draft" ? "Publish" : "Publish changes"}
        </Button>
      ) : null}
      <Dialog
        onOpenChange={(open) => {
          if (!open && !busy) close();
        }}
        open={asking}
      >
        <DialogContent className="max-w-lg">
          {done ? (
            <div className="grid justify-items-center gap-6 px-6 pt-12 pb-8 text-center sm:px-10">
              <SetupWings
                className="w-60!"
                motion="open"
                works={setup.items.flatMap((one) => one.shown ?? [])}
              />
              <DialogTitle className="text-title font-semibold text-balance">
                {setup.name} is published
              </DialogTitle>
              <InputCopy
                className="w-full"
                value={`${location.origin}${setupHref(setup.id, setup.name)}`}
              />
              <Button className="w-full" onClick={close} variant="primary">
                Done
              </Button>
            </div>
          ) : (
            <div className="grid gap-6 p-6 sm:p-8">
              <DialogTitle className="pr-8 text-title font-semibold">
                Publish this setup
              </DialogTitle>
              <PlaceChoice
                lines={{
                  listed: "On your profile and the works’ pages",
                  unlisted: "Only with the link",
                }}
                onChange={setPlace}
                value={place}
              />
              <Button
                className="w-full font-semibold"
                loading={busy}
                onClick={async () => {
                  if (await act({ act: "publish", place })) setDone(true);
                }}
                variant="primary"
              >
                Publish
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
