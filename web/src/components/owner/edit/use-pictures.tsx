"use client";

import { ImagePlus } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useOwner } from "@/components/owner/owner-context";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useWriterPictures } from "@/components/ui/writer/use-writer-pictures";
import type { WriterPictures } from "@/components/ui/writer/Writer";

// the list may change during an upload, so the newest onAdded is the one called
export function usePictures(
  role: "avatar_alt" | "expression" | "gallery" | "pack_item",
  onAdded: (ids: string[], names: string[], replaces?: string) => void,
) {
  const { addPicture, work } = useOwner();
  const [adding, setAdding] = useState(false);
  const [replacing, setReplacing] = useState<string>();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const latest = useRef(onAdded);
  latest.current = onAdded;
  const made = useRef<string[]>([]);
  useEffect(() => () => made.current.forEach(URL.revokeObjectURL), []);

  async function add(files: Iterable<File> | null, replaces?: string) {
    const chosen = [...(files ?? [])].filter((one) =>
      one.type.startsWith("image/"),
    );
    if (!chosen.length || adding) return;
    setAdding(true);
    setReplacing(replaces);
    const ids: string[] = [];
    try {
      for (const file of chosen) {
        const id = await addPicture(file, role);
        const url = URL.createObjectURL(file);
        made.current.push(url);
        setPreviews((now) => ({ ...now, [id]: url }));
        ids.push(id);
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "The picture wasn’t added. Try again.",
      );
    }
    if (ids.length)
      latest.current(
        ids,
        chosen.map((one) => one.name.replace(/\.[^.]+$/, "")),
        replaces,
      );
    setAdding(false);
    setReplacing(undefined);
  }

  const { media } = work;
  const thumb = useCallback(
    (id: string) =>
      (previews[id] ?? media.find((one) => one.id === id)?.thumbUrl)?.replace(
        "_blurred/",
        "/",
      ),
    [media, previews],
  );
  return {
    add,
    adding,
    replacing,
    thumb,
    whole: (id: string) =>
      previews[id] ??
      media.find((one) => one.id === id)?.mediumUrl.replace("_blurred/", "/"),
  };
}

// the pictures among the writing on a work's page
export function useNotePictures(): WriterPictures {
  const { addPicture } = useOwner();
  return useWriterPictures((file) => addPicture(file, "notes"));
}

export function AddPictures({
  adding,
  button,
  children,
  className,
  many = false,
  onFiles,
  variant,
}: {
  adding: boolean;
  button?: Ref<HTMLButtonElement>;
  children: ReactNode;
  className?: string;
  many?: boolean;
  onFiles: (files: FileList | null) => void;
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        className={className}
        loading={adding}
        ref={button}
        onClick={() => picker.current?.click()}
        variant={variant}
      >
        {adding ? null : <ImagePlus aria-hidden="true" />} {children}
      </Button>
      <input
        accept="image/*"
        hidden
        multiple={many}
        onChange={(event) => {
          onFiles(event.target.files);
          event.target.value = "";
        }}
        ref={picker}
        type="file"
      />
    </>
  );
}
