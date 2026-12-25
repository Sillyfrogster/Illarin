import type {
  BrowseWork,
  NsfwPreference,
  WorkConnectedApp,
  WorkDetail,
} from "@/lib/api/query";
import type { Focus } from "./cover-focus";
import { workSlug } from "./work-url";

export const LEAST_WORKS = 2;
export const MOST_WORKS = 20;
export const SETUP_NAME = 80;

export type SetupPlace = "draft" | "listed" | "unlisted";

export type SetupItem = {
  id: string;
  work: string;
  words: string;
  // what the work was called when it was added, told to the maker once it is gone
  called: Pick<BrowseWork, "name" | "type">;
};

export type SetupPage = { items: SetupItem[]; name: string; note: string };

export type SetupWork = BrowseWork & { focus?: Focus };

export type Getting = Pick<
  WorkDetail,
  | "allowedApps"
  | "appFormats"
  | "downloads"
  | "hasPrivatePrompts"
  | "id"
  | "latestVersion"
  | "name"
  | "readerApp"
  | "type"
> & { apps: WorkConnectedApp[] };

export type ShownItem = Omit<SetupItem, "called"> & {
  called?: SetupItem["called"];
  work: string;
  shown?: SetupWork;
  get?: Getting;
};

export type SetupHead = {
  id: string;
  isOwner: boolean;
  maker: string;
  name: string;
  place: SetupPlace;
  // edits to a published setup that visitors can't see yet
  waiting: boolean;
};

export type ShownSetup = SetupHead & {
  items: ShownItem[];
  note: string;
  preference: NsfwPreference;
};

export type SetupCardView = SetupHead & {
  count: number;
  note: string;
  works: SetupWork[];
  words?: string;
  hidden?: boolean;
  // whether it already holds the work someone is about to add
  has?: boolean;
};

// off means the work's creator keeps every setup off its page
export type SetupsWith = { off: boolean; setups: SetupCardView[] };

export type SetupChange =
  | { act: "save"; page: SetupPage }
  | { act: "publish"; place?: SetupPlace }
  | { act: "place"; place: SetupPlace }
  | { act: "add"; item: SetupItem }
  | { act: "hide"; hidden: boolean; work: string }
  | { act: "discard" | "delete" | "restore" };

export const setupName = (name: string) => name.trim() || "Untitled setup";

export function setupHref(id: string, name: string): string {
  const slug = workSlug(name);
  return slug ? `/s/${id}/${slug}` : `/s/${id}`;
}

export const newItem = (
  work: Pick<BrowseWork, "id" | "name" | "type">,
): SetupItem => ({
  id: crypto.randomUUID(),
  work: work.id,
  words: "",
  called: { name: work.name, type: work.type },
});
