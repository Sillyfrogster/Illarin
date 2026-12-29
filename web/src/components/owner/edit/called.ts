import type { EditPart, PartContent } from "@/components/owner/save-part";
import { type ListContent, MAIN, type Node } from "@/lib/item-list";

type Called = { one: string; many: string };
const called = (one: string, many = `${one}s`): Called => ({ one, many });

// the app finds these lines by name, so only what they say can change
export const isKeyed = ({ id }: EditPart) => id === "prompt_nudges";

export function calledIn({ content, id }: EditPart): Called {
  if ("entries" in content) return called("entry", "entries");
  if ("fragments" in content) return called("prompt");
  if ("scripts" in content) return called("script");
  if ("variables" in content) return called("option");
  if ("looks" in content) return called("look");
  if ("records" in content) return called("character");
  if ("modes" in content) return called("color set");
  if ("stylesheets" in content || "global" in content)
    return called("stylesheet");
  if ("texts" in content)
    return id.endsWith("greetings") ? called("greeting") : called("text");
  return called("part");
}

export function nameless(node: Node, at: number, content: ListContent): string {
  if (node.id === MAIN) return "Main stylesheet";
  if ("modes" in content && content.modes.length === 1) return "Colors";
  if ("looks" in content) return `Look ${at + 2}`;
  const { one } = calledIn({ content, id: "", name: "" });
  return `${one[0].toUpperCase()}${one.slice(1)} ${at + 1}`;
}

export function isEmpty(content: PartContent): boolean {
  if ("text" in content) return !content.text.trim();
  if ("turns" in content) return !content.turns.length;
  if ("images" in content) return !content.images.length;
  if ("settings" in content) return !content.settings.length;
  if ("links" in content) return !content.links.length;
  if ("fields" in content) return !content.fields.length;
  return false;
}
