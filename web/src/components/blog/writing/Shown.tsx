"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { PostByline, PostHeader, PostMedia } from "@/lib/api/query";
import { type Focus, shownFocus } from "@/lib/cover-focus";
import { useOrigins } from "@/lib/origins";
import { postContents } from "@/lib/post-contents";
import { readPostWorks, worksIn } from "@/lib/post-works";
import { ArticleBody } from "../ArticleBody";
import { ArticleContents } from "../ArticleContents";
import { PostHead } from "../PostHead";
import { PostWorks } from "../PostWorks";

// a post the way readers get it, before they do
export function Shown({
  body,
  byline,
  contents = false,
  header,
  id,
  media,
  publishedAt,
  slug,
  summary,
  title,
}: {
  body: string;
  byline: PostByline;
  contents?: boolean;
  header?: PostHeader | null;
  id: string;
  media: PostMedia[];
  publishedAt?: string;
  slug: string;
  summary: string;
  title: string;
}) {
  const { site } = useOrigins();
  const ids = worksIn(body, site);
  const { data: works } = useQuery({
    enabled: ids.length > 0,
    queryFn: () => readPostWorks(ids),
    queryKey: ["post-works", ids],
  });
  const held = header && media.find((one) => one.id === header.mediaId);
  const focus = useFocus(held?.url);
  const entries = contents ? postContents(body) : [];
  return (
    <article>
      <PostHead
        picture={
          held && header
            ? {
                alt: header.alt,
                focus,
                height: held.height,
                url: held.url,
                width: held.width,
              }
            : null
        }
        post={{
          byline,
          id,
          publishedAt,
          slug,
          summary,
          title: title || "Untitled",
        }}
      >
        {header?.caption ? (
          <p className="text-meta text-mute">{header.caption}</p>
        ) : null}
      </PostHead>
      <div className="post-columns mt-8 items-start">
        <div className="min-w-0 max-lg:order-1">
          <ArticleBody
            body={body}
            media={media}
            showWorks={(shown) =>
              works ? <PostWorks held={works} ids={shown} /> : null
            }
            site={site}
          />
        </div>
        {entries.length ? (
          <aside className="lg:sticky lg:top-[calc(var(--header-height)+5rem)]">
            <ArticleContents entries={entries} />
          </aside>
        ) : null}
      </div>
    </article>
  );
}

function useFocus(url?: string) {
  const [focus, setFocus] = useState<Focus>();
  useEffect(() => {
    setFocus(undefined);
    if (!url) return;
    const image = new Image();
    image.onload = () => setFocus(shownFocus(image));
    image.src = url;
    return () => {
      image.onload = null;
    };
  }, [url]);
  return focus;
}
