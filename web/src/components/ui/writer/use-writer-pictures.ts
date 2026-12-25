"use client";

import { useMemo, useRef } from "react";
import { copyOutsidePicture } from "@/lib/api/query";
import { useWrittenPictures } from "../written-picture";
import type { WriterPictures } from "./Writer";

export function useWriterPictures(
  upload: (file: File) => Promise<string>,
): WriterPictures {
  const { find, keep } = useWrittenPictures();
  const latest = useRef(upload);
  latest.current = upload;
  return useMemo(() => {
    const add = async (file: File) => {
      const id = await latest.current(file);
      await keep(id, file);
      return id;
    };
    return {
      add,
      copy: async (address) => add(await copyOutsidePicture(address)),
      find,
    };
  }, [find, keep]);
}
