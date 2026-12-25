import type { ComponentProps } from "react";
import { readCover } from "@/lib/cover-tones";
import { PostHead } from "./PostHead";

// the newest post stands on the front page with this same top, so opening it moves nothing
export async function PostTop({
  picture,
  ...rest
}: ComponentProps<typeof PostHead>) {
  const focus = picture ? (await readCover(picture.url)).focus : undefined;
  return <PostHead {...rest} picture={picture && { ...picture, focus }} />;
}
