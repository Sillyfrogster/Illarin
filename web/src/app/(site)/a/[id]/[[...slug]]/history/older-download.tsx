"use client";

import { CircleAlert, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type DownloadFormat,
  fetchRecordedVersionDownloads,
} from "@/lib/api/query";
import { downloadAddress, orderedFormats } from "@/lib/work-send";

type Older =
  | { state: "none" }
  | { state: "reading" }
  | { state: "ready"; format: DownloadFormat; number: number }
  | { state: "refused"; refusal: string };

/** useOlderDownload loads the file an older version downloads as, once the reader moves to it. */
export function useOlderDownload(workId: string, number: number | null): Older {
  const [older, setOlder] = useState<Older>({ state: "none" });
  useEffect(() => {
    if (number === null) {
      setOlder({ state: "none" });
      return;
    }
    let live = true;
    setOlder({ state: "reading" });
    fetchRecordedVersionDownloads(workId, number).then((answer) => {
      if (!live) return;
      const format = answer.offered
        ? orderedFormats(answer.offered.downloads)[0]
        : undefined;
      setOlder(
        format
          ? { state: "ready", format, number }
          : {
              state: "refused",
              refusal:
                ("refusal" in answer && answer.refusal) ||
                "This version cannot be written in any format Illarin offers.",
            },
      );
    });
    return () => {
      live = false;
    };
  }, [workId, number]);
  return older;
}

export function OlderButton({
  button,
  older,
  onDownload,
  version,
  workId,
}: {
  button: React.RefObject<HTMLElement | null>;
  older: Older;
  onDownload: () => void;
  version: string;
  workId: string;
}) {
  if (older.state === "refused") {
    return (
      <p className="flex items-start gap-2 text-meta text-mute">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        {older.refusal}
      </p>
    );
  }
  if (older.state !== "ready") {
    return (
      <Button className="min-w-fit grow sm:max-w-80" loading variant="primary">
        Download {version}
      </Button>
    );
  }
  return (
    <Button
      render={
        <a
          href={downloadAddress({
            workId,
            format: older.format.format,
            version: older.number,
          })}
          onClick={onDownload}
        />
      }
      className="min-w-fit grow sm:max-w-80"
      ref={button as React.Ref<HTMLButtonElement>}
      variant="primary"
    >
      <Download aria-hidden="true" />
      Download {version}
    </Button>
  );
}
