import { Fragment, type ReactNode } from "react";
import { Block, Inline } from "@/components/ui/RichText";
import { WrittenPictures } from "@/components/ui/written-picture";
import type { PostMedia } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { codeLanguage } from "@/lib/code-highlight";
import { postHeadings } from "@/lib/post-contents";
import { worksOf } from "@/lib/post-works";
import { readRichText } from "@/lib/rich-text";
import { PostCode } from "./PostCode";

const HEADING = [
  "mt-14 mb-4 text-title font-semibold leading-tight tracking-[-0.02em]",
  "mt-10 mb-3 text-section font-semibold leading-snug tracking-[-0.015em]",
  "mt-8 mb-2 text-article font-semibold",
];

export const heldIn = (media: PostMedia[]) =>
  Object.fromEntries(
    media.map(({ height, id, url, width }) => [id, { height, url, width }]),
  );

// works named in neighboring paragraphs are shown together
export function ArticleBody({
  body,
  media,
  site,
  showWorks,
}: {
  body: string;
  media: PostMedia[];
  site: string;
  showWorks?: (ids: string[]) => ReactNode;
}) {
  const { blocks } = readRichText(body);
  const headings = postHeadings(blocks);
  const shown = blocks.map((block) => (showWorks ? worksOf(block, site) : []));
  return (
    <WrittenPictures held={heldIn(media)}>
      <div className="post-body flow-root text-ink/90 [overflow-wrap:anywhere] [&>*+:not(h2,h3,h4,h5,h6)]:mt-5 [&>:first-child]:mt-0">
        {blocks.map((block, index) => {
          const key = index;
          const heading = headings.get(index);
          if (showWorks && shown[index].length) {
            if (shown[index - 1]?.length) return null;
            const next = shown.findIndex(
              (ids, at) => at > index && !ids.length,
            );
            const run = shown.slice(index, next < 0 ? undefined : next);
            return (
              <Fragment key={key}>
                {showWorks([...new Set(run.flat())])}
              </Fragment>
            );
          }
          if (block.kind === "code")
            return (
              <PostCode
                key={key}
                language={codeLanguage(block.language)}
                source={block.text}
              />
            );
          if (block.kind !== "heading" || !heading)
            return <Block block={block} key={key} />;
          const Tag = `h${Math.min(heading.rank + 1, 6)}` as "h2" | "h3";
          return (
            <Tag
              className={cn(
                "scroll-mt-24 text-ink",
                HEADING[heading.level - 1],
                block.align === "center" && "text-center",
                block.align === "right" && "text-right",
              )}
              id={heading.anchor}
              key={key}
            >
              <Inline nodes={block.children} />
            </Tag>
          );
        })}
      </div>
    </WrittenPictures>
  );
}
