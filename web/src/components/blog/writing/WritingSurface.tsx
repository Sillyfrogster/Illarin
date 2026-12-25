"use client";

import { useWriterPictures } from "@/components/ui/writer/use-writer-pictures";
import { Writer } from "@/components/ui/writer/Writer";
import type { PostMedia } from "@/lib/api/query";

export function WritingSurface({
  body,
  onBusy,
  onChange,
  onUpload,
}: {
  body: string;
  onBusy: (busy: boolean) => void;
  onChange: (body: string) => void;
  onUpload: (file: File) => Promise<PostMedia | null>;
}) {
  const pictures = useWriterPictures(async (file) => {
    const added = await onUpload(file);
    if (!added) throw new Error("The picture wasn’t added. Try again.");
    return added.id;
  });
  return (
    <Writer
      className="mt-group pb-14 font-prose text-article text-ink [--writer-height:50svh]"
      kit="page"
      label="Post"
      onBusy={onBusy}
      onText={onChange}
      pictures={pictures}
      placeholder="Write the post, or paste it"
      value={body}
    />
  );
}
