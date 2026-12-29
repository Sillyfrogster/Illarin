"use client";

import { ImageUp } from "lucide-react";
import { useRef } from "react";
import { cn, focusRing } from "@/lib/cn";
import { PICTURE_TYPES } from "@/lib/picture-types";
import { useOwner } from "./owner-context";

export function PicturePicker({
  disabled = false,
  label,
  onPick,
  picture,
  saving,
}: {
  disabled?: boolean;
  label: string;
  onPick: (file: File) => void;
  picture?: string;
  saving: boolean;
}) {
  const { busy } = useOwner();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        aria-label={picture ? `Change the ${label}` : `Add a ${label}`}
        className={cn(
          "relative grid aspect-3/4 w-full cursor-pointer place-items-center overflow-hidden rounded-(--radius-control) bg-fill text-mute hover:text-ink",
          saving && "animate-pulse",
          focusRing,
        )}
        disabled={disabled || Boolean(busy)}
        onClick={() => picker.current?.click()}
        type="button"
      >
        {picture ? (
          <>
            <CoverThumb url={picture} />
            <span className="absolute inset-x-0 bottom-0 bg-media py-1.5 text-center text-meta font-medium text-on-media">
              Change
            </span>
          </>
        ) : (
          <ImageUp aria-hidden="true" className="size-5" />
        )}
      </button>
      <input
        accept={PICTURE_TYPES}
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) onPick(picked);
        }}
        ref={picker}
        type="file"
      />
    </>
  );
}

export function CoverThumb({ url }: { url: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img
      alt=""
      className="absolute inset-0 size-full object-cover object-top"
      src={url.replace("_blurred/", "/")}
    />
  );
}
