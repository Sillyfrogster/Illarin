"use client";

import { RotateCcw } from "lucide-react";
import { type SyntheticEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  centeredFrame,
  cutOut,
  type Frame,
  ImageCrop,
} from "@/components/ui/image-crop";

/** Files the crop cannot keep intact, which upload as they are. */
export function cropsCleanly(file: File): boolean {
  return file.type !== "image/gif" && file.type.startsWith("image/");
}

/** CropPicture lets a person frame a chosen picture before it uploads. */
export function CropPicture({
  aspect,
  file,
  onCancel,
  onDone,
  title,
}: {
  aspect: number;
  file: File | null;
  onCancel: () => void;
  onDone: (file: File) => void;
  title: string;
}) {
  return (
    <Dialog
      onOpenChange={(open) => (open ? null : onCancel())}
      open={file !== null}
    >
      <DialogContent className="max-w-[44rem]">
        {file ? (
          <CropBody
            aspect={aspect}
            file={file}
            onCancel={onCancel}
            onDone={onDone}
            title={title}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function CropBody({
  aspect,
  file,
  onCancel,
  onDone,
  title,
}: {
  aspect: number;
  file: File;
  onCancel: () => void;
  onDone: (file: File) => void;
  title: string;
}) {
  const image = useRef<HTMLImageElement | null>(null);
  const [src, setSrc] = useState("");
  const [frame, setFrame] = useState<Frame | null>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function center() {
    if (image.current) setFrame(centeredFrame(image.current, aspect));
  }

  function loaded(event: SyntheticEvent<HTMLImageElement>) {
    image.current = event.currentTarget;
    center();
  }

  async function apply() {
    if (!image.current || !frame) return;
    setBusy(true);
    setTrouble("");
    try {
      onDone(await cutOut(image.current, frame, file));
    } catch (error) {
      setTrouble(
        error instanceof Error
          ? error.message
          : "The picture could not be cropped.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-5 p-5 sm:p-6">
      <div className="pr-12">
        <DialogTitle className="text-section font-medium text-ink">
          {title}
        </DialogTitle>
        <DialogDescription className="mt-1 text-meta text-mute">
          Drag the frame to choose what shows. Corners resize it.
        </DialogDescription>
      </div>
      <div className="grid min-h-0 place-items-center overflow-hidden rounded-control bg-media p-3">
        <ImageCrop frame={frame} onFrame={setFrame} onLoad={loaded} src={src} />
      </div>
      {trouble ? (
        <p className="text-meta text-stop" role="alert">
          {trouble}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={!frame}
          loading={busy}
          onClick={() => void apply()}
          variant="primary"
        >
          Use this crop
        </Button>
        <Button disabled={busy} onClick={() => onDone(file)}>
          Use the whole picture
        </Button>
        <Button disabled={busy} onClick={center} variant="ghost">
          <RotateCcw aria-hidden="true" />
          Start again
        </Button>
        <Button
          className="ml-auto"
          disabled={busy}
          onClick={onCancel}
          variant="ghost"
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
