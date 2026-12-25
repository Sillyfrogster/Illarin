import { Block, Inline } from "@/components/ui/RichText";
import { WrittenPictures } from "@/components/ui/written-picture";
import type { PostMedia } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { codeLanguage } from "@/lib/code-highlight";
import { postHeadings } from "@/lib/post-contents";
import { readRichText } from "@/lib/rich-text";
import { PostCode } from "./PostCode";

const HEADING = [
  "mt-12 mb-4 text-title font-medium leading-tight",
  "mt-10 mb-3 text-section font-medium leading-snug",
  "mt-8 mb-2 text-ui font-semibold",
];

export const heldIn = (media: PostMedia[]) =>
  Object.fromEntries(
    media.map(({ height, id, url, width }) => [id, { height, url, width }]),
  );

export function ArticleBody({
  body,
  media,
}: {
  body: string;
  media: PostMedia[];
}) {
  const { blocks } = readRichText(body);
  const headings = postHeadings(blocks);
  return (
    <WrittenPictures held={heldIn(media)}>
      <div className="flow-root font-prose text-article break-words text-ink [&>*+:not(h2,h3,h4)]:mt-5">
        {blocks.map((block, index) => {
          const key = index;
          const heading = headings.get(index);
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
          const Tag = `h${heading.level + 1}` as "h2" | "h3" | "h4";
          return (
            <Tag
              className={cn(
                "scroll-mt-28 font-display",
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
