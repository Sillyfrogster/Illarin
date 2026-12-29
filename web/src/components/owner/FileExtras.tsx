"use client";

import { Download, Images, Layers2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { fetchPreservedData, type PreservedData } from "@/lib/api/query";
import { editorOf, TOOLS } from "./edit-contents";
import { useOwner } from "./owner-context";
import { RemoveFromFile } from "./RemoveFromFile";

const TEXTS = new Intl.ListFormat("en-US");

export function FileExtras() {
  const owner = useOwner();
  const { readPart, work } = owner;
  const [all, setAll] = useState<PreservedData[]>([]);
  const [asking, setAsking] = useState<PreservedData>();
  const [shown, setShown] = useState<string[]>([]);
  useEffect(() => {
    void Promise.all([fetchPreservedData(work.id), readPart("gallery")]).then(
      ([held, gallery]) => {
        setAll(held);
        setShown(
          gallery && "images" in gallery
            ? gallery.images.map((one) => one.mediaId)
            : [],
        );
      },
    );
  }, [readPart, work]);

  const old = work.preservedPrompts ?? 0;
  const others = all.filter((one) => !one.picture);
  const left = all.filter(
    ({ picture }) =>
      picture && !(picture.mediaId && shown.includes(picture.mediaId)),
  ).length;
  const gallery = left ? editorOf(owner, TOOLS.gallery) : undefined;
  const texts = others.flatMap((one) => one.texts ?? []).length;
  const looks = texts ? editorOf(owner, TOOLS.looks) : undefined;
  return (
    <>
      {gallery ? (
        <Button className="justify-self-start" onClick={() => gallery.start()}>
          <Images aria-hidden="true" />
          {left === 1
            ? "1 picture not in the gallery"
            : `${left} pictures not in the gallery`}
        </Button>
      ) : null}
      {others.length ? (
        <div>
          <p className="text-ui text-mute">
            Also in the file, but not shown on the page:
          </p>
          <ul className="m-0 mt-1 list-none p-0">
            {others.map((one) => (
              <li
                className="flex items-center justify-between gap-3 text-ui"
                key={one.name}
              >
                <span className="min-w-0">
                  <span className="block truncate">{one.label}</span>
                  {one.texts?.length ? (
                    <span className="block text-meta text-mute">
                      Has text the page doesn’t show:{" "}
                      {TEXTS.format(
                        one.texts.map(({ label, name }) =>
                          name ? `${name} (${label})` : label,
                        ),
                      )}
                      .
                    </span>
                  ) : null}
                </span>
                <Button
                  aria-label={`Remove ${one.label}`}
                  onClick={() => setAsking(one)}
                  size="icon-compact"
                  variant="ghost"
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          {looks ? (
            <Button className="mt-2" onClick={() => looks.start()}>
              <Layers2 aria-hidden="true" /> Use the text in a look
            </Button>
          ) : null}
        </div>
      ) : null}
      {old ? (
        <div className="grid justify-items-start gap-2">
          <p className="text-ui text-mute">
            {old === 1
              ? "One private prompt from LumiHub isn’t in this preset."
              : `${old} private prompts from LumiHub aren’t in this preset.`}{" "}
            Only you can get {old === 1 ? "it" : "them"}.
          </p>
          <Button
            render={<a href={`/api/v1/works/${work.id}/preserved-prompts`} />}
          >
            <Download aria-hidden="true" /> Download {old === 1 ? "it" : "them"}
          </Button>
        </div>
      ) : null}
      <RemoveFromFile
        asking={asking}
        onClose={() => setAsking(undefined)}
        onRemoved={(name) =>
          setAll((now) => now.filter((one) => one.name !== name))
        }
      />
    </>
  );
}
