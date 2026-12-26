import { type ReactNode, ViewTransition } from "react";
import { PhoneCopy } from "@/components/media/PhoneCopy";
import { cn } from "@/lib/cn";
import type { Focus } from "@/lib/cover-focus";
import { postPictureTransition } from "@/lib/view-transitions";
import { PostLink } from "./PostLink";

type Shown = {
  alt: string;
  focus?: Focus;
  height: number;
  mediumUrl?: string;
  url: string;
  width: number;
};

export function PostPicture({
  children,
  className,
  href,
  id,
  picture,
  priority = false,
}: {
  children?: ReactNode;
  className?: string;
  href?: string;
  id: string;
  picture: Shown;
  priority?: boolean;
}) {
  const image = (
    <PhoneCopy url={picture.mediumUrl}>
      {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
      <img
        alt={href ? "" : picture.alt}
        fetchPriority={priority ? "high" : undefined}
        height={picture.height}
        loading={priority ? undefined : "lazy"}
        src={picture.url}
        style={{
          objectPosition: picture.focus
            ? `${picture.focus.x}% ${picture.focus.y}%`
            : undefined,
        }}
        width={picture.width}
      />
    </PhoneCopy>
  );
  return (
    <ViewTransition {...postPictureTransition(id)}>
      <div className={cn("post-picture", className)}>
        {href ? (
          <PostLink
            aria-hidden="true"
            className="block size-full"
            href={href}
            tabIndex={-1}
          >
            {image}
          </PostLink>
        ) : (
          image
        )}
        {children}
      </div>
    </ViewTransition>
  );
}
