import { EditorView } from "@codemirror/view";
import { treeOf } from "@/components/ui/writer/syntax";
import { cn } from "@/lib/cn";
import { postHeadings } from "@/lib/post-contents";
import { readRichText } from "@/lib/rich-text";

export function Outline({ body }: { body: string }) {
  const headings = [...postHeadings(readRichText(body).blocks).values()];
  const shown = headings.flatMap((one, at) =>
    one.label && one.level < 3 ? { ...one, at } : [],
  );
  if (shown.length < 2) return null;
  return (
    <nav aria-label="Headings">
      <ol className="contents-rail m-0 list-none p-0">
        {shown.map((one) => (
          <li key={one.anchor}>
            <button
              className={cn(
                "text-ui leading-snug text-mute transition-colors duration-160 hover:text-ink",
                one.level === 2 && "pl-8!",
              )}
              onClick={() => goTo(one.at)}
              type="button"
            >
              {one.label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function goTo(at: number) {
  const words = document.querySelector<HTMLElement>("#post-words .cm-content");
  const view = words && EditorView.findFromDOM(words);
  if (!view) return;
  const heading = treeOf(view.state.doc).children.filter(
    (one) => one.type === "heading",
  )[at];
  const spot = heading?.position?.end.offset;
  if (spot === undefined) return;
  view.focus();
  view.dispatch({
    effects: EditorView.scrollIntoView(spot, { y: "start", yMargin: 140 }),
    selection: { anchor: spot },
  });
}
