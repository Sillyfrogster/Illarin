import { Check, Info, TriangleAlert } from "lucide-react";
import { memo, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { headingRanks } from "@/lib/heading-ranks";
import {
  type RichAlign,
  type RichBlock,
  type RichInline,
  type RichPicture,
  readable,
  readRichText,
} from "@/lib/rich-text";
import { Spoiler } from "./spoiler";
import { WrittenPicture } from "./written-picture";

export const RichText = memo(function RichText({
  text,
  className,
  belowHeading = 2,
}: {
  text: string;
  className?: string;
  belowHeading?: number;
}) {
  const { blocks } = readRichText(text);
  if (blocks.length === 0) return null;
  return (
    <div
      className={cn(
        "flow-root [&>*+*]:mt-[0.85em] [&>*+:is(h2,h3,h4,h5,h6)]:mt-[1.5em]",
        className,
      )}
    >
      <Blocks blocks={blocks} belowHeading={belowHeading} />
    </div>
  );
});

function Blocks({
  blocks,
  belowHeading,
}: {
  blocks: RichBlock[];
  belowHeading: number;
}) {
  const ranks = headingRanks(
    blocks.flatMap((one) => (one.kind === "heading" ? one.depth : [])),
  );
  let at = 0;
  return (
    <>
      {blocks.map((block, index) => (
        <Block
          block={block}
          // biome-ignore lint/suspicious/noArrayIndexKey: Blocks follow the writing and hold no local state.
          key={index}
          belowHeading={
            block.kind === "heading"
              ? belowHeading + ranks[at++] - 1
              : belowHeading
          }
        />
      ))}
    </>
  );
}

const LIST =
  "list-disc pl-[1.35em] [&_li+li]:mt-[0.35em] [&_ul]:mt-[0.35em] [&_ul]:list-[circle] [&_ol]:mt-[0.35em]";

const ALIGN: Record<RichAlign, string> = {
  center: "text-center",
  right: "text-right",
};

// the pictures of a paragraph that holds nothing else
function picturesIn(nodes: RichInline[]) {
  const shown: { href?: string; picture: RichPicture }[] = [];
  for (const node of nodes) {
    if (node.kind === "break") continue;
    if (node.kind === "text" && !node.text.trim()) continue;
    if (node.kind === "picture") shown.push({ picture: node });
    else if (node.kind === "link") {
      const [only, ...others] = node.children;
      if (only?.kind !== "picture" || others.length) return [];
      shown.push({ href: node.href, picture: only });
    } else return [];
  }
  return shown;
}

function Shown({ href, picture }: { href?: string; picture: RichPicture }) {
  const image = <WrittenPicture alone linked={!!href} picture={picture} />;
  return href ? <Away href={href}>{image}</Away> : image;
}

function Pictures({
  align,
  shown,
}: {
  align?: RichAlign;
  shown: ReturnType<typeof picturesIn>;
}) {
  const drawn = shown.map((one, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: Pictures follow the writing and hold no local state.
    <Shown key={index} {...one} />
  ));
  if (shown.some(({ picture }) => picture.side)) return drawn;
  return (
    <div
      className={cn(
        "flex flex-wrap items-start gap-3",
        shown.length > 1 && "[&_figure]:min-w-[8rem] [&_figure]:flex-1",
        align === "center" && "justify-center",
        align === "right" && "justify-end",
      )}
    >
      {drawn}
    </div>
  );
}

const HEADINGS = ["text-[1.5em]", "text-[1.25em]", "text-[1.1em]"];

export function Block({
  block,
  belowHeading = 2,
}: {
  block: RichBlock;
  belowHeading?: number;
}) {
  if (block.kind === "clear") return <div className="clear-both" />;

  if (block.kind === "paragraph") {
    const shown = picturesIn(block.children);
    if (shown.length) return <Pictures align={block.align} shown={shown} />;
    return (
      <p className={block.align ? ALIGN[block.align] : undefined}>
        <Inline nodes={block.children} />
      </p>
    );
  }

  if (block.kind === "rule") {
    return <hr className="my-[1.4em] border-0 border-t border-rule" />;
  }

  if (block.kind === "callout") {
    const Icon = block.tone === "stop" ? TriangleAlert : Info;
    return (
      <aside
        className={cn(
          "flex gap-3 rounded-control px-4 py-3",
          block.tone === "stop" ? "bg-stop-wash" : "bg-accent-wash",
        )}
      >
        <Icon
          aria-hidden="true"
          className={cn(
            "mt-[0.3em] size-[1em] shrink-0",
            block.tone === "stop" ? "text-stop" : "text-accent",
          )}
        />
        <div className="min-w-0 flex-1 [&>*+*]:mt-[0.6em]">
          {block.title ? (
            <p className="font-ui font-medium text-ink">{block.title}</p>
          ) : null}
          <Blocks blocks={block.children} belowHeading={belowHeading} />
        </div>
      </aside>
    );
  }

  if (block.kind === "heading") {
    const Tag = `h${Math.min(belowHeading + 1, 6)}` as
      | "h2"
      | "h3"
      | "h4"
      | "h5"
      | "h6";
    return (
      <Tag
        className={cn(
          "font-ui font-semibold text-ink leading-tight",
          HEADINGS[block.depth - 1] ?? "text-[1em]",
          block.align && ALIGN[block.align],
        )}
      >
        <Inline nodes={block.children} />
      </Tag>
    );
  }

  if (block.kind === "code") {
    return (
      <pre
        className="overflow-x-auto rounded-control bg-deep px-4 py-3 font-mono text-[0.86em] leading-relaxed text-ink/90"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: A block that scrolls sideways has to be reachable by keyboard.
        tabIndex={0}
      >
        {block.text}
      </pre>
    );
  }

  if (block.kind === "table") {
    return <Table block={block} />;
  }

  if (block.kind === "quote") {
    return (
      <blockquote className="border-rule border-l-2 pl-[1em] text-mute italic">
        <Blocks blocks={block.children} belowHeading={belowHeading} />
      </blockquote>
    );
  }

  if (block.ordered) {
    return (
      <ol className={cn(LIST, "list-decimal [&_ol]:list-[lower-alpha]")}>
        {block.items.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: Items follow the writing and hold no local state.
          <li key={index}>
            <Blocks blocks={item} belowHeading={belowHeading} />
          </li>
        ))}
      </ol>
    );
  }

  if (block.checked) {
    const checked = block.checked;
    return (
      <ul className="[&>li+li]:mt-[0.35em]">
        {block.items.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: Items follow the writing and hold no local state.
          <li className="flex gap-2.5" key={index}>
            <span
              className={cn(
                "mt-[0.3em] inline-flex size-[1em] shrink-0 items-center justify-center rounded-[4px]",
                checked[index]
                  ? "bg-action text-on-accent"
                  : "inset-ring-[1.5px] inset-ring-edge",
              )}
            >
              {checked[index] ? (
                <Check
                  aria-hidden="true"
                  className="size-[0.75em]"
                  strokeWidth={3}
                />
              ) : null}
              <span className="sr-only">
                {checked[index] ? "Done: " : "Not done: "}
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <Blocks blocks={item} belowHeading={belowHeading} />
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className={LIST}>
      {block.items.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Items follow the writing and hold no local state.
        <li key={index}>
          <Blocks blocks={item} belowHeading={belowHeading} />
        </li>
      ))}
    </ul>
  );
}

const CELL = "px-3 py-2 align-top first:pl-0 last:pr-0";

function Table({ block }: { block: Extract<RichBlock, { kind: "table" }> }) {
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full border-collapse text-left">
        {block.head ? (
          <thead>
            <tr className="border-rule border-b">
              {block.head.map((cell, index) => (
                <th
                  className={cn(CELL, "font-semibold text-ink")}
                  // biome-ignore lint/suspicious/noArrayIndexKey: Cells follow the writing and hold no local state.
                  key={index}
                  scope="col"
                >
                  <Inline nodes={cell} />
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {block.rows.map((row, index) => (
            <tr
              className="border-rule/60 border-b last:border-b-0"
              // biome-ignore lint/suspicious/noArrayIndexKey: Rows follow the writing and hold no local state.
              key={index}
            >
              {row.map((cell, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: Cells follow the writing and hold no local state.
                <td className={CELL} key={at}>
                  <Inline nodes={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Inline({ nodes }: { nodes: RichInline[] }) {
  return (
    <>
      {nodes.map((node, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Runs follow the writing and hold no local state.
        <InlineNode node={node} key={index} />
      ))}
    </>
  );
}

function InlineNode({ node }: { node: RichInline }) {
  switch (node.kind) {
    case "text":
      return <>{node.text}</>;
    case "break":
      return <br />;
    case "code":
      return (
        <code className="rounded-control bg-deep px-[0.35em] py-[0.1em] font-mono text-[0.86em] [overflow-wrap:anywhere]">
          {node.text}
        </code>
      );
    case "emphasis":
      return (
        <em>
          <Inline nodes={node.children} />
        </em>
      );
    case "strong":
      return (
        <strong>
          <Inline nodes={node.children} />
        </strong>
      );
    case "delete":
      return (
        <del className="decoration-mute/70">
          <Inline nodes={node.children} />
        </del>
      );
    case "underline":
      return (
        <u className="underline-offset-[3px]">
          <Inline nodes={node.children} />
        </u>
      );
    case "highlight":
      return (
        <mark className="rounded-[3px] bg-accent/30 px-[0.15em] text-ink">
          <Inline nodes={node.children} />
        </mark>
      );
    case "spoiler":
      return (
        <Spoiler>
          <Inline nodes={node.children} />
        </Spoiler>
      );
    case "color":
      return (
        <span style={{ color: readable(node.color) }}>
          <Inline nodes={node.children} />
        </span>
      );
    case "picture":
      return <WrittenPicture alone={false} linked={false} picture={node} />;
    default:
      return (
        <Away href={node.href}>
          <Inline nodes={node.children} />
        </Away>
      );
  }
}

function Away({ children, href }: { children: ReactNode; href: string }) {
  return (
    <a
      className="text-ink underline decoration-accent/55 underline-offset-[3px] [overflow-wrap:anywhere] hover:decoration-accent"
      href={href}
      rel="noreferrer nofollow"
      target={href.startsWith("/") ? undefined : "_blank"}
    >
      {children}
    </a>
  );
}
