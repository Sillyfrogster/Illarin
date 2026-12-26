"use client";

import { useState } from "react";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { Section } from "@/components/work-page/Section";
import { cn, focusRing } from "@/lib/cn";
import { type Script, tidy } from "@/lib/work-view";
import { useCharacter } from "./character-context";

function captured(find: string): string[] {
  const names: string[] = [];
  for (let at = 0; at < find.length; at++) {
    if (find[at] === "\\") at++;
    else if (find[at] === "(" && find[at + 1] !== "?") {
      const word = find
        .slice(0, at)
        .match(/([A-Za-z][A-Za-z -]*):[^A-Za-z]*(\\s\*)?$/);
      const name = word?.[1]?.trim() ?? "Text";
      names.push(name[0].toUpperCase() + name.slice(1));
    }
  }
  return names;
}

// sealed because strangers write these scripts
function page(script: Script, styles: string): string {
  const names = captured(script.find);
  const filled = script.replace
    .replace(/\$(\d+)/g, (_, at) => names[Number(at) - 1] ?? "Text")
    .replace(/\$(<[^>]+>|&)|\{\{match\}\}/gi, "Text")
    .replace(/<details(?![^>]*\bopen\b)/gi, "<details open");
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:0;padding:20px;color:#e6e6ea;background:#101012;font:15px/1.6 system-ui}</style>${styles}${filled}`;
}

function visible(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>|\s+/g, "");
}

// an open frame breaks React's dev build
export function Scripts() {
  const { scripts: listed } = useCharacter();
  const covered = Boolean(useMaybeOwner()?.opened);
  const styles = listed
    .flatMap((one) => one.replace.match(/<style[\s\S]*?<\/style>/gi) ?? [])
    .join("");
  const drawn = listed.findIndex(
    (one) =>
      /<(div|details|table)\b/i.test(one.replace) && visible(one.replace),
  );
  const [picked, setPicked] = useState(Math.max(0, drawn));
  const at = Math.min(picked, listed.length - 1);
  const script = listed[at];
  if (!script) return null;
  const onlyStyle = !visible(script.replace) && /<style/i.test(script.replace);
  const visual =
    !onlyStyle &&
    /<(div|details|span|table|style|p|b|i|br|hr|q)\b/i.test(script.replace);
  return (
    <Section id="regex" title="Regex scripts">
      <div className="grid items-start gap-x-8 gap-y-5 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <ul className="m-0 flex max-h-[30rem] list-none flex-col gap-1 overflow-y-auto p-0">
          {listed.map((one, index) => (
            <li key={one.id ?? one.name}>
              <button
                aria-pressed={index === at}
                className={cn(
                  "w-full cursor-pointer rounded-control px-4 py-2.5 text-left text-ui text-mute hover:bg-fill hover:text-ink aria-pressed:bg-accent-wash aria-pressed:text-ink",
                  focusRing,
                )}
                onClick={() => setPicked(index)}
                type="button"
              >
                {tidy(one.name) || `Script ${index + 1}`}
                {one.enabled ? "" : " (off)"}
              </button>
            </li>
          ))}
        </ul>
        <div className="min-w-0">
          {covered ? null : visual ? (
            <iframe
              className="block h-96 w-full rounded-art border-0 bg-media"
              key={at}
              sandbox=""
              srcDoc={page(script, styles)}
              title={`What ${tidy(script.name)} makes`}
            />
          ) : (
            <p className="rounded-art bg-plane px-5 py-4 text-prose text-ink/85">
              {onlyStyle
                ? "Adds the styling the other scripts use."
                : script.replace.trim()
                  ? "Swaps the matched text for the text below."
                  : "Removes the text it matches, so you never see it in the chat."}
            </p>
          )}
          <details className="mt-3">
            <summary
              className={cn(
                "w-fit cursor-pointer rounded-control py-1 text-ui text-mute hover:text-ink",
                focusRing,
              )}
            >
              Show the code
            </summary>
            <pre className="mt-2 max-h-72 overflow-auto rounded-art bg-plane p-4 font-mono text-meta text-ink/80 whitespace-pre-wrap [overflow-wrap:anywhere]">
              {script.find}
              {"\n\n"}
              {script.replace}
            </pre>
          </details>
        </div>
      </div>
    </Section>
  );
}
