"use client";

import type { ThemeFile } from "@/lib/api/query";
import type { Item, Node } from "@/lib/item-list";
import { ColorsForm } from "./ColorsForm";
import { EntryForm } from "./EntryForm";
import type { Section } from "./fields";
import { OptionForm } from "./OptionForm";
import { PersonForm } from "./PersonForm";
import { PromptForm } from "./PromptForm";
import { ScriptForm } from "./ScriptForm";
import { SheetForm } from "./SheetForm";
import { TextForm } from "./TextForm";

export type FormProps<T> = {
  fresh: boolean;
  item: T;
  onChange: (part: Partial<T>, reveals?: boolean) => void;
  onRemove: () => void;
};

export type Files = {
  all: ThemeFile[];
  onChange: (files: ThemeFile[]) => void;
};

export function ItemForm({
  called,
  files,
  keyed,
  main,
  node,
  section,
  ...rest
}: Omit<FormProps<Item>, "item"> & {
  called: string;
  files?: Files;
  keyed: boolean;
  main: boolean;
  node: Node;
  section: Section;
}) {
  const { item } = node;
  if (!item || "mediaId" in item) return null;
  if ("css" in item)
    return <SheetForm {...rest} files={files} item={item} main={main} />;
  if ("lumiaName" in item) return <PersonForm {...rest} item={item} />;
  if ("widget" in item) return <OptionForm {...rest} item={item} />;
  if ("find" in item) return <ScriptForm {...rest} item={item} />;
  if ("colors" in item) return <ColorsForm {...rest} item={item} />;
  if ("keys" in item)
    return <EntryForm {...rest} item={item} section={section} />;
  if ("enabled" in item)
    return <PromptForm {...rest} item={item} section={section} />;
  return <TextForm {...rest} called={called} item={item} keyed={keyed} />;
}
