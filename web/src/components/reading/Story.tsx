import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const MARKS = /(\*\*[^*]+\*\*|\*[^*]+\*|["“][^"“”\n]+["”])/g;

export function Story({
  className,
  text,
}: {
  className?: string;
  text: string;
}) {
  const paragraphs = text
    .replace(/<[^>\n]{1,200}>/g, "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !/^[-*_\s]+$/.test(line));
  return (
    <div
      className={cn("[overflow-wrap:anywhere] [&>p+p]:mt-[0.8em]", className)}
    >
      {paragraphs.map((line, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Paragraphs follow the writing and hold no local state.
        <p key={at}>{inline(line)}</p>
      ))}
    </div>
  );
}

function inline(line: string): ReactNode {
  const heading = line.match(/^#{1,6}\s+(.*)$/);
  if (heading)
    return (
      <strong className="font-semibold text-ink">
        {heading[1].replace(/\*/g, "")}
      </strong>
    );
  return line.split(MARKS).map((part, at) => {
    const key = `${at}`;
    if (/^["“]/.test(part) && /["”]$/.test(part))
      return (
        <span className="text-accent" key={key}>
          {part.replace(/\*/g, "")}
        </span>
      );
    if (part.startsWith("**"))
      return (
        <strong className="font-semibold text-ink" key={key}>
          {part.slice(2, -2)}
        </strong>
      );
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2)
      return (
        <em className="text-ink/75" key={key}>
          {part.slice(1, -1)}
        </em>
      );
    return <Fragment key={key}>{part.replace(/\*/g, "")}</Fragment>;
  });
}
