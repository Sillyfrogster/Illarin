"use client";

import { ImageOff } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/cn";
import { useOrigins } from "@/lib/origins";
import type { RichPicture } from "@/lib/rich-text";
import { ImageZoom } from "./image-zoom";

export type HeldPicture = { height?: number; url: string; width?: number };
export type FindPicture = (id: string) => HeldPicture | undefined;

type Written = {
  find: FindPicture;
  // shows a picture just added, before the page is read again
  keep: (id: string, file: File) => Promise<void>;
};

const Held = createContext<Written>({
  find: () => undefined,
  keep: async () => {},
});

export const useWrittenPictures = () => useContext(Held);

function heldIn(file: File): Promise<HeldPicture> {
  const url = URL.createObjectURL(file);
  return new Promise((settle) => {
    const image = new Image();
    image.onload = () =>
      settle({ height: image.naturalHeight, url, width: image.naturalWidth });
    image.onerror = () => settle({ url });
    image.src = url;
  });
}

export function WrittenPictures({
  children,
  held,
}: {
  children: ReactNode;
  held: Record<string, HeldPicture>;
}) {
  const added = useRef<Record<string, HeldPicture>>({});
  const [count, setCount] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: The count makes the page draw a picture once it is added.
  const written = useMemo(
    (): Written => ({
      find: (id) => added.current[id] ?? held[id],
      keep: async (id, file) => {
        added.current[id] = await heldIn(file);
        setCount((now) => now + 1);
      },
    }),
    [count, held],
  );
  useEffect(
    () => () => {
      for (const { url } of Object.values(added.current))
        URL.revokeObjectURL(url);
    },
    [],
  );
  return <Held.Provider value={written}>{children}</Held.Provider>;
}

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// a downloaded file names its pictures by their full address, so one uploaded again still finds them
export function pictureAt(address: string, site: string) {
  if (address.startsWith("media:")) return address.slice("media:".length);
  if (!URL.canParse(address)) return;
  const { origin, pathname } = new URL(address);
  const [, folder, id] = pathname.split("/");
  if (origin === new URL(site).origin && folder === "media" && ID.test(id))
    return id;
}

export const hostOf = (address: string) =>
  URL.canParse(address) ? new URL(address).host.replace(/^www\./, "") : "";

// a picture on another site is only named, since loading it would tell that site who is reading
export function WrittenPicture({
  alone,
  linked,
  picture,
}: {
  alone: boolean;
  linked: boolean;
  picture: RichPicture;
}) {
  const { find } = useContext(Held);
  const { site } = useOrigins();
  const { address, alt, caption, side, width } = picture;
  const id = pictureAt(address, site);
  const held = id
    ? (find(id) ??
      (address.startsWith("media:") ? undefined : { url: address }))
    : undefined;
  if (!held) {
    const host = hostOf(address);
    const words = (
      <>
        <ImageOff aria-hidden="true" className="size-[1em] shrink-0" />
        {alt || "Picture"}
        {host && !id ? ` on ${host}` : ""}
      </>
    );
    const look = "inline-flex items-center gap-[0.4em] text-mute";
    return linked || id ? (
      <span className={look}>{words}</span>
    ) : (
      <a
        className={cn(look, "underline underline-offset-[3px] hover:text-ink")}
        href={address}
        rel="noreferrer nofollow"
        target="_blank"
      >
        {words}
      </a>
    );
  }
  const image = (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img
      alt={alt}
      className={cn(
        "max-w-full",
        alone ? "block h-auto rounded-(--corner,12px)" : "inline-block",
      )}
      height={held.height}
      loading="lazy"
      src={held.url}
      style={{
        width: alone || !width ? undefined : width,
        height: "auto",
        maxHeight: alone || width ? undefined : "1.6em",
      }}
      width={held.width}
    />
  );
  if (!alone) return image;
  return (
    <figure
      className={cn(
        "m-0 max-w-full",
        side === "left" && "float-left mr-6 mb-3",
        side === "right" && "float-right mb-3 ml-6",
      )}
      style={{
        width:
          width ??
          (side ? "40%" : held.width ? `min(100%, ${held.width}px)` : "100%"),
      }}
    >
      {linked ? (
        image
      ) : (
        <ImageZoom alt={alt} detailSrc={held.url} plain>
          {image}
        </ImageZoom>
      )}
      {caption ? (
        <figcaption className="mt-2 text-[0.88em] text-mute">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
