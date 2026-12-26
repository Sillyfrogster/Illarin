"use client";

import { FilePlus2, X } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { toast } from "@/components/ui/toast";
import type { ThemeFile, ThemeStylesheet } from "@/lib/api/query";
import { fileWeight } from "@/lib/file-weight";
import { CodeField, NameField, RemoveButton } from "./fields";
import type { Files, FormProps } from "./ItemForm";

export function SheetForm({
  files,
  fresh,
  item,
  main,
  onChange,
  onRemove,
}: FormProps<ThemeStylesheet> & { files?: Files; main: boolean }) {
  return (
    <div>
      {main ? (
        <h2 className="dress-name py-1.5 text-[calc(clamp(1.75rem,3vw,2.5rem)*var(--dress-size))] leading-[1.1] tracking-[-0.02em]">
          Main stylesheet
        </h2>
      ) : (
        <>
          <NameField
            fresh={fresh}
            onChange={(name) => onChange({ name })}
            value={item.name}
          />
          <Segmented
            aria-label="When someone gets the theme"
            className="mt-5 w-full max-w-60"
            onValueChange={(next) => onChange({ enabled: next === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
            value={item.enabled ? "on" : "off"}
          />
        </>
      )}
      <CodeField
        aria-label="Code"
        className="mt-6 min-h-[24rem]"
        onChange={(event) => onChange({ css: event.target.value })}
        value={item.css}
      />
      {files ? <Carried {...files} /> : null}
      {main ? null : (
        <div className="mt-8">
          <RemoveButton onClick={onRemove}>Remove stylesheet</RemoveButton>
        </div>
      )}
    </div>
  );
}

function Carried({ all, onChange }: Files) {
  const picker = useRef<HTMLInputElement>(null);
  const attach = async (chosen: FileList | null) => {
    if (!chosen?.length) return;
    try {
      onChange([...all, ...(await Promise.all([...chosen].map(themeFile)))]);
    } catch {
      toast.error("Those files couldn’t be read. Try again.");
    }
    if (picker.current) picker.current.value = "";
  };
  return (
    <section className="mt-10">
      <h3 className="text-article font-semibold text-ink">Files it uses</h3>
      {all.length ? (
        <ul className="m-0 mt-3 grid list-none p-0">
          {all.map((one, at) => (
            <li
              className="flex min-h-12 items-center gap-4 border-b border-rule"
              key={one.id ?? one.path}
            >
              <code className="min-w-0 flex-1 truncate font-mono text-meta text-ink">
                {one.path}
              </code>
              <span className="text-meta text-mute">
                {fileWeight(
                  one.bytes ?? Math.round(((one.data?.length ?? 0) * 3) / 4),
                )}
              </span>
              <Button
                aria-label={`Remove ${one.path}`}
                onClick={() => onChange(all.filter((_, other) => other !== at))}
                size="icon-compact"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Button className="mt-4" onClick={() => picker.current?.click()}>
        <FilePlus2 aria-hidden="true" /> Add a font or picture
      </Button>
      <input
        accept="font/*,image/*,.woff,.woff2,.ttf,.otf"
        hidden
        multiple
        onChange={(event) => void attach(event.target.files)}
        ref={picker}
        type="file"
      />
    </section>
  );
}

async function themeFile(file: File): Promise<ThemeFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let from = 0; from < bytes.length; from += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(from, from + 0x8000));
  return {
    data: btoa(binary),
    id: crypto.randomUUID(),
    mediaType: file.type || undefined,
    path: `assets/${file.name.replaceAll("\\", "-")}`,
  };
}
