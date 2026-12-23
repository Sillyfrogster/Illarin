"use client";

import { useMemo } from "react";
import { type FrameParts, PageFrame } from "@/components/work-page/PageFrame";
import type { Built, Parts } from "@/components/work-page/page-context";
import { Topics } from "@/components/work-page/Topics";
import { cn, focusRing } from "@/lib/cn";
import type { ExtensionView } from "@/lib/extension-view";
import { ExtensionProvider, useExtension } from "./extension-context";
import { Features } from "./Features";
import { Install } from "./Install";
import { Permissions } from "./Permissions";
import { Places } from "./Places";
import { Tour } from "./Tour";

const NONE: Parts = { title: "", all: [] };
const README = "README";

function Readme() {
  return <Topics name={README} topics={useExtension().readme} />;
}

function Lead() {
  const { homepage, repository } = useExtension();
  const links = [
    { label: "Source code", url: repository },
    { label: "Website", url: homepage },
  ].filter((one) => one.url);
  if (!links.length) return null;
  return (
    <p className="flex flex-wrap gap-x-5">
      {links.map(({ label, url }) => (
        <a
          className={cn(
            "rounded-chip font-semibold text-accent hover:underline",
            focusRing,
          )}
          href={url}
          key={label}
          rel="noreferrer nofollow"
          target="_blank"
        >
          {label}
        </a>
      ))}
    </p>
  );
}

export function ExtensionFrame({
  extension,
  ...frame
}: FrameParts & { extension: ExtensionView }) {
  const pictures = frame.view.pictures.length;
  const built = useMemo(() => {
    const { adds, app, intro, places, readme, told } = extension;
    const sections: Built[] = [];
    if (pictures > 1)
      sections.push({ id: "gallery", label: "Gallery", Draw: Tour });
    if (intro || told.before || told.features.length)
      sections.push({ id: "what", label: "What it does", Draw: Features });
    if (places.length || adds.length)
      sections.push({ id: "places", label: `In ${app}`, Draw: Places });
    sections.push(
      { id: "permissions", label: "Permissions", Draw: Permissions },
      { id: "install", label: "Install and update", Draw: Install },
    );
    if (readme.length)
      sections.push({ id: "guide", label: README, Draw: Readme, last: true });
    return sections;
  }, [extension, pictures]);
  return (
    <ExtensionProvider value={extension}>
      <PageFrame
        {...frame}
        built={built}
        content={extension}
        Lead={Lead}
        parts={NONE}
      />
    </ExtensionProvider>
  );
}
