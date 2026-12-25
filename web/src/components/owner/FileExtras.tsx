"use client";

import { Download, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  deletePreservedData,
  fetchPreservedData,
  type PreservedData,
} from "@/lib/api/query";
import { useDraftedChanges } from "@/lib/drafted-changes";
import { useOwner } from "./owner-context";

export function FileExtras() {
  const { work } = useOwner();
  const candidate = useDraftedChanges();
  const router = useRouter();
  const [all, setAll] = useState<PreservedData[]>([]);
  const [asking, setAsking] = useState<PreservedData>();
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    void fetchPreservedData(work.id).then(setAll);
  }, [work.id]);

  async function remove({ name }: PreservedData) {
    setRemoving(true);
    try {
      await deletePreservedData(candidate, work.id, name);
      setAll((now) => now.filter((one) => one.name !== name));
      setAsking(undefined);
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "It wasn’t removed. Try again.",
      );
    }
    setRemoving(false);
  }

  const old = work.preservedPrompts ?? 0;
  return (
    <>
      {all.length ? (
        <div>
          <p className="text-ui text-mute">
            Also in the file, but not shown on the page:
          </p>
          <ul className="m-0 mt-1 list-none p-0">
            {all.map((one) => (
              <li
                className="flex items-center justify-between gap-3 text-ui"
                key={one.name}
              >
                <span className="min-w-0 truncate">{one.label}</span>
                <Button
                  aria-label={`Remove ${one.label}`}
                  onClick={() => setAsking(one)}
                  size="icon-compact"
                  variant="ghost"
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {old ? (
        <div className="grid justify-items-start gap-2">
          <p className="text-ui text-mute">
            {old === 1
              ? "One private prompt from LumiHub isn’t in this preset."
              : `${old} private prompts from LumiHub aren’t in this preset.`}{" "}
            Only you can get {old === 1 ? "it" : "them"}.
          </p>
          <Button asChild>
            <a href={`/api/v1/works/${work.id}/preserved-prompts`}>
              <Download aria-hidden="true" /> Download{" "}
              {old === 1 ? "it" : "them"}
            </a>
          </Button>
        </div>
      ) : null}
      <AlertDialog
        onOpenChange={(open) => !open && setAsking(undefined)}
        open={Boolean(asking)}
      >
        <AlertDialogContent>
          <AlertDialogTitle>Remove {asking?.label}?</AlertDialogTitle>
          <AlertDialogDescription>
            Downloads won’t have it anymore. To get it back, you’d have to
            upload your file again.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="ghost">Cancel</Button>
            </AlertDialogCancel>
            <Button
              loading={removing}
              onClick={() => asking && void remove(asking)}
              variant="stop"
            >
              Remove
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
