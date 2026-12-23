import { useEffect, useState } from "react";
import type { Made } from "./send-file";

export type Going = {
  id: number;
  file: File;
  sent: number;
  started: boolean;
  error?: string;
  work?: Made;
};

export const said = ({ error, sent, started, work }: Going) =>
  error
    ? error
    : work
      ? "Opening its page"
      : !started
        ? "Waiting"
        : sent < 1
          ? `${Math.round(sent * 100)}% sent`
          : "Reading the file";

export function usePicture(file?: File) {
  const [picture, setPicture] = useState("");
  useEffect(() => {
    if (!file?.type.startsWith("image/")) return;
    const address = URL.createObjectURL(file);
    setPicture(address);
    return () => {
      URL.revokeObjectURL(address);
      setPicture("");
    };
  }, [file]);
  return picture;
}
