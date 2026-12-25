import { type RichBlock, type RichInline, readRichText } from "@/lib/rich-text";

const line = (one: RichInline): string => {
  if (one.kind === "text" || one.kind === "code") return one.text;
  if (one.kind === "break") return " ";
  return "children" in one ? one.children.map(line).join("") : "";
};

const block = (one: RichBlock): string => {
  if (one.kind === "paragraph" || one.kind === "heading")
    return one.children.map(line).join("");
  if (one.kind === "list") return one.items.flat().map(block).join(" ");
  return "children" in one ? one.children.map(block).join(" ") : "";
};

export function plainWords(text: string) {
  const { blocks } = readRichText(text);
  const heading = blocks.findIndex((one) => one.kind === "heading");
  const first = heading > 0 ? blocks.slice(0, heading) : blocks;
  return first.map(block).join(" ").trim();
}
