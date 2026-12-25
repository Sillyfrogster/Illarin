"use client";

import { Check, PenLine, Plus, Trash2 } from "lucide-react";
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useNotePictures } from "@/components/owner/edit/use-pictures";
import { useMaybeOwner, useOwner } from "@/components/owner/owner-context";
import { NOTES } from "@/components/owner/save-part";
import { Button } from "@/components/ui/button";
import { RichText } from "@/components/ui/RichText";
import { toast } from "@/components/ui/toast";
import { scrolls, Writer } from "@/components/ui/writer/Writer";
import { cn } from "@/lib/cn";
import type { Spot } from "@/lib/text-spot";
import { usePage } from "./page-context";

type Own = { value: string; write: (text: string) => void };
type Props = {
  // names the button shown while there is no text to click on
  add?: string;
  children?: ReactNode;
  code?: boolean;
  className?: string;
  label: string;
  onEdit?: () => void;
  onRemove?: () => void;
  // a text the page keeps itself, instead of one in the file
  own?: Own;
  single?: boolean;
  spot?: Spot;
};

export function Editable(props: Props) {
  const { writing } = usePage();
  const reaches = props.spot || props.own || props.onEdit;
  return writing && reaches ? <Live {...props} /> : props.children;
}

// the page catches up a moment after a save, so the new text stands in until then
function Live({
  add,
  children,
  className,
  code = false,
  label,
  onEdit,
  onRemove,
  own,
  single = false,
  spot,
}: Props) {
  const owner = useMaybeOwner();
  const [raw, setRaw] = useState<{ text: string; from?: Place }>();
  const [kept, setKept] = useState<string>();
  const typed = useRef<string>(undefined);
  const work = owner?.work;
  // biome-ignore lint/correctness/useExhaustiveDependencies: A new read of the work is what ends the wait.
  useEffect(() => setKept(undefined), [work]);
  if (!owner) return children;
  const As = single ? "span" : "div";

  async function begin(from?: Place) {
    if (onEdit) return onEdit();
    if (!owner) return;
    if (own) return setRaw({ text: own.value, from });
    if (!spot) return;
    try {
      const text = await owner.readText(spot);
      if (text === null) throw new Error();
      setRaw({ text, from });
    } catch {
      toast.error("This didn’t open. Try again.");
    }
  }
  const write = (text: string) => {
    if (own) own.write(text);
    else if (spot && owner.writeText(spot, text)) typed.current = text;
  };
  const finish = () => {
    if (!own && typed.current !== undefined) setKept(typed.current);
    typed.current = undefined;
    setRaw(undefined);
  };

  const tools = (
    <>
      {onRemove ? (
        <button
          aria-label={`Remove ${label}`}
          onClick={() => {
            finish();
            setKept("");
            onRemove();
          }}
          onMouseDown={(event) => event.preventDefault()}
          type="button"
        >
          <Trash2 aria-hidden="true" />
        </button>
      ) : null}
      <button
        onClick={finish}
        onMouseDown={(event) => event.preventDefault()}
        type="button"
      >
        <Check aria-hidden="true" /> Done
      </button>
    </>
  );

  if (raw)
    return (
      <As className={cn("edits relative block", className)} data-open="">
        {code || single ? (
          <>
            <Field
              from={raw.from}
              label={label}
              onDone={finish}
              onType={write}
              single={single}
              text={raw.text}
            />
            <span className="edits-tools">
              <span>{tools}</span>
            </span>
          </>
        ) : (
          <Written
            from={raw.from}
            label={label}
            onDone={finish}
            onPage={own !== undefined || spot?.part === NOTES}
            onType={write}
            text={raw.text}
            tools={tools}
          />
        )}
      </As>
    );

  if (add && !kept)
    return (
      <Button className={className} onClick={() => void begin()}>
        <Plus aria-hidden="true" /> {add}
      </Button>
    );

  return (
    <As
      className={cn("edits relative block", className)}
      onClick={(event: MouseEvent<HTMLElement>) =>
        void begin(placeOf(event, event.currentTarget))
      }
    >
      <As className="edits-text block">
        {kept === undefined ? (
          children
        ) : (
          <Kept plain={code || single} text={kept} />
        )}
      </As>
      <span className="edits-tools">
        <span>
          <button
            aria-label={`Edit ${label}`}
            onClick={(event) => {
              event.stopPropagation();
              void begin();
            }}
            type="button"
          >
            <PenLine aria-hidden="true" />
          </button>
        </span>
      </span>
    </As>
  );
}

function Kept({ plain, text }: { plain: boolean; text: string }) {
  if (plain) return <span className="block whitespace-pre-wrap">{text}</span>;
  return <RichText className="reading text-ink/90" text={text} />;
}

type Place = { after: string; before: string; part: number; y: number };

// remembers which words were clicked, since the file's own text can differ from what the page shows
function placeOf(event: MouseEvent, box: HTMLElement): Place {
  const found = document.caretPositionFromPoint?.(event.clientX, event.clientY);
  const words = found?.offsetNode.nodeType === 3 ? found.offsetNode : undefined;
  const text = words && box.contains(words) ? (words.textContent ?? "") : "";
  const { height, top } = box.getBoundingClientRect();
  return {
    after: text.slice(found?.offset ?? 0).slice(0, 24),
    before: text.slice(0, found?.offset ?? 0).slice(-24),
    part: (event.clientY - top) / Math.max(1, height),
    y: event.clientY,
  };
}

function offsetIn(text: string, { after, before, part }: Place): number {
  const guess = Math.round(text.length * Math.min(1, Math.max(0, part)));
  const nearest = (words: string) => {
    let best = -1;
    for (
      let at = text.indexOf(words);
      at >= 0;
      at = text.indexOf(words, at + 1)
    )
      if (best < 0 || Math.abs(at - guess) < Math.abs(best - guess)) best = at;
    return best;
  };
  for (const length of [24, 10]) {
    if (after.length >= Math.min(length, 5)) {
      const at = nearest(after.slice(0, length));
      if (at >= 0) return at;
    }
    if (before.length >= Math.min(length, 5)) {
      const words = before.slice(-length);
      const at = nearest(words);
      if (at >= 0) return at + words.length;
    }
  }
  return guess;
}

// browsers write a new line as a break or as a character, and leave a spare one at the end
function writtenIn(box: HTMLElement): string {
  let text = "";
  const walk = (node: Node) => {
    if (node.nodeType === 3) text += node.textContent;
    else if (node.nodeName === "BR") text += "\n";
    else node.childNodes.forEach(walk);
  };
  walk(box);
  return text === "\n" ? "" : text;
}

// the bar's panels open elsewhere on the page, so focus moving there doesn't end the typing
function Written({
  from,
  label,
  onDone,
  onPage,
  onType,
  text,
  tools,
}: {
  from?: Place;
  label: string;
  onDone: () => void;
  onPage: boolean;
  onType: (text: string) => void;
  text: string;
  tools: ReactNode;
}) {
  const { hold } = useOwner();
  const pictures = useNotePictures();
  const box = useRef<HTMLDivElement>(null);
  const [start] = useState(() =>
    from
      ? { at: offsetIn(text, from), y: from.y }
      : { at: text.length, y: undefined },
  );
  const [busy, setBusy] = useState(false);
  useEffect(() => hold(), [hold]);
  const leave = () =>
    setTimeout(() => {
      const now = document.activeElement;
      const within =
        box.current?.contains(now) || now?.closest("[data-writer-panel]");
      if (box.current && document.hasFocus() && !within && !busy) onDone();
    });
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: It only hears the writing inside it lose focus.
    <div onBlur={leave} ref={box}>
      <Writer
        className="edits-writer reading"
        end={
          <span className="edits-pill">
            {busy ? (
              <span className="px-3 leading-8">Adding pictures</span>
            ) : (
              tools
            )}
          </span>
        }
        kit={onPage ? "page" : "file"}
        label={label}
        onBusy={setBusy}
        onDone={busy ? undefined : onDone}
        onText={onType}
        pictures={onPage ? pictures : undefined}
        placeholder={`Write the ${label}`}
        start={start}
        toolbar="over"
        value={text}
      />
    </div>
  );
}

function Field({
  from,
  label,
  onDone,
  onType,
  single,
  text,
}: {
  from?: Place;
  label: string;
  onDone: () => void;
  onType: (text: string) => void;
  single: boolean;
  text: string;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const { hold } = useOwner();
  useEffect(() => hold(), [hold]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: The text is set once, and the browser keeps it from then on.
  useLayoutEffect(() => {
    const field = box.current;
    if (!field) return;
    field.textContent = text;
    field.focus({ preventScroll: true });
    const words = field.firstChild;
    const caret = document.createRange();
    if (words) caret.setStart(words, from ? offsetIn(text, from) : text.length);
    else caret.setStart(field, 0);
    caret.collapse(true);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(caret);
    const { top } = caret.getBoundingClientRect();
    if (from && top)
      scrolls(field)?.scrollBy({ top: top - from.y + 12, behavior: "instant" });
  }, []);
  const keys = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" || (single && event.key === "Enter")) {
      event.preventDefault();
      event.stopPropagation();
      onDone();
    }
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: A text box can't take the shape of the writing around it.
    <span
      aria-label={label}
      aria-multiline={!single}
      className="edits-field block"
      contentEditable="plaintext-only"
      data-placeholder={`Write the ${label}`}
      onBlur={() => {
        if (document.hasFocus()) onDone();
      }}
      onInput={(event) => {
        const next = writtenIn(event.currentTarget);
        onType(single ? next.replace(/\s*\n\s*/g, " ") : next);
      }}
      onKeyDown={keys}
      ref={box}
      role="textbox"
      suppressContentEditableWarning
      tabIndex={0}
    />
  );
}
