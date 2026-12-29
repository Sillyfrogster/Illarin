"use client";

import { useState } from "react";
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
import type { PreservedData } from "@/lib/api/query";
import { useOwner } from "./owner-context";

export function RemoveFromFile({
  asking,
  nextFocus,
  onClose,
  onRemoved,
}: {
  asking?: PreservedData;
  nextFocus?: () => HTMLElement | undefined;
  onClose: () => void;
  onRemoved: (name: string) => void;
}) {
  const { removeFromFile } = useOwner();
  const [removing, setRemoving] = useState(false);

  async function remove({ name }: PreservedData) {
    setRemoving(true);
    try {
      await removeFromFile(name);
      onRemoved(name);
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "It wasn’t removed. Try again.",
      );
    }
    setRemoving(false);
  }

  return (
    <AlertDialog
      onOpenChange={(open) => !open && onClose()}
      open={Boolean(asking)}
    >
      <AlertDialogContent finalFocus={() => nextFocus?.() ?? true}>
        <AlertDialogTitle>
          Remove {asking?.label} from your file?
        </AlertDialogTitle>
        <AlertDialogDescription>
          Downloads won’t have it anymore. To get it back, you’d have to upload
          your file again.
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button variant="ghost" />}>
            Cancel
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
  );
}
