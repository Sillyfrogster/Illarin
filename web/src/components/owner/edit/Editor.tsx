"use client";

import { Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Opened, useOwner } from "@/components/owner/owner-context";
import type { EditPart, PartContent } from "@/components/owner/save-part";
import { Trouble } from "@/components/owner/Trouble";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { FullPage, FullPageHeader } from "@/components/work-page/Reader";
import { Workbench } from "./Workbench";

const SAME_CHANGE = 900;
const REMEMBERED = 60;

type Past = { id?: string; parts: EditPart[] };

export function Editor() {
  const { arriving, closeEditor, opened } = useOwner();
  const [last, setLast] = useState(opened);
  useEffect(() => {
    if (opened) setLast(opened);
  }, [opened]);

  const isOpen = opened !== undefined;
  const close = useRef(closeEditor);
  close.current = closeEditor;
  useEffect(() => {
    if (!isOpen) return;
    history.pushState(null, "", `${location.pathname}#edit`);
    const back = () => close.current();
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [isOpen]);

  const now = opened ?? last;
  return (
    <FullPage onClose={() => arriving || history.back()} open={isOpen}>
      {now ? <Inside key={now.parts.join()} opened={now} /> : null}
    </FullPage>
  );
}

function Inside({ opened }: { opened: Opened }) {
  const { arriving, readParts, saving, writePart } = useOwner();
  const [parts, setParts] = useState<EditPart[]>();
  const [past, setPast] = useState<Past[]>([]);
  const [id, setId] = useState(opened.item);
  const [wrote, setWrote] = useState(false);
  const latest = useRef({ key: "", at: 0 });
  // biome-ignore lint/correctness/useExhaustiveDependencies: The parts are read once, and what is typed here is newer from then on.
  useEffect(() => {
    let gone = false;
    readParts(opened)
      .then((read) => {
        if (!read.length) throw new Error();
        if (!gone) setParts(read);
      })
      .catch(() => {
        if (gone) return;
        toast.error("This didn’t open. Try again.");
        history.back();
      });
    return () => {
      gone = true;
    };
  }, []);

  function write(
    part: string,
    content: PartContent,
    key: string,
    reveals = false,
  ) {
    if (!parts) return;
    const now = Date.now();
    const same =
      latest.current.key === key && now - latest.current.at < SAME_CHANGE;
    latest.current = { key, at: now };
    if (!same) setPast([...past.slice(-REMEMBERED), { id, parts }]);
    setParts((now) =>
      now?.map((one) => (one.id === part ? { ...one, content } : one)),
    );
    setWrote(true);
    writePart(part, content, reveals);
  }

  function undo() {
    const before = past.at(-1);
    if (!before) return;
    setPast(past.slice(0, -1));
    setId(before.id);
    setParts(before.parts);
    latest.current = { key: "", at: 0 };
    for (const one of before.parts)
      if (parts?.find((other) => other.id === one.id)?.content !== one.content)
        writePart(one.id, one.content, true);
  }

  const title = `${opened.title[0].toUpperCase()}${opened.title.slice(1)}`;
  return (
    <>
      <FullPageHeader part={title}>
        <div className="ml-auto flex items-center gap-1.5">
          <p
            aria-live="polite"
            className="mr-2 text-meta whitespace-nowrap text-mute max-sm:sr-only"
          >
            {saving ? "Saving" : wrote ? "Saved" : null}
          </p>
          <Button
            aria-label="Undo"
            className="max-sm:w-11 max-sm:px-0"
            disabled={!past.length}
            onClick={undo}
            variant="ghost"
          >
            <Undo2 aria-hidden="true" />
            <span className="max-sm:hidden">Undo</span>
          </Button>
          <Button
            className="font-semibold"
            disabled={arriving}
            onClick={() => history.back()}
            variant="primary"
          >
            Done
          </Button>
        </div>
      </FullPageHeader>
      <Trouble />
      {parts ? (
        <Workbench id={id} onPick={setId} onWrite={write} parts={parts} />
      ) : (
        <div className="grid flex-1 place-items-center text-mute">
          <Spinner />
        </div>
      )}
    </>
  );
}
