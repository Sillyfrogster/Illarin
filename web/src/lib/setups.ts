import type { BrowseWork } from "@/lib/api/query";
import type {
  Setup,
  SetupCard,
  SetupItem,
  SetupPlace,
  SetupsWithWork,
} from "./api/shapes";
import type { Focus } from "./cover-focus";
import { workSlug } from "./work-url";

export type { SetupGet, SetupPlace } from "./api/shapes";

export const LEAST_WORKS = 2;
export const MOST_WORKS = 20;
export const SETUP_NAME = 80;

export type SetupWork = BrowseWork & { focus?: Focus };
export type ShownItem = Omit<SetupItem, "shown"> & { shown?: SetupWork };
export type ShownSetup = Omit<Setup, "items"> & { items: ShownItem[] };
export type SetupCardView = Omit<SetupCard, "works"> & { works: SetupWork[] };
export type SetupsWith = Omit<SetupsWithWork, "setups"> & {
  setups: SetupCardView[];
};

export type SetupChange =
  | {
      act: "save";
      page: Pick<ShownSetup, "items" | "name" | "note">;
      removed: string[];
    }
  | { act: "publish"; place?: SetupPlace }
  | { act: "place"; place: SetupPlace }
  | { act: "add"; work: string }
  | { act: "hide"; hidden: boolean; work: string }
  | { act: "discard" | "delete" | "restore" };

export const isAdult = ({ items }: Pick<ShownSetup, "items">) =>
  items.some((one) => one.shown?.isNsfw);

export const setupName = (name: string) => name.trim() || "Untitled setup";

export function setupHref(id: string, name: string): string {
  const slug = workSlug(name);
  return slug ? `/s/${id}/${slug}` : `/s/${id}`;
}
