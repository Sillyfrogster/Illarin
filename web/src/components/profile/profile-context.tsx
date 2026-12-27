"use client";

import { createContext, useContext } from "react";
import type { ProfilePictureKind } from "@/lib/api/profile";
import type {
  BrowseFilters,
  BrowsePage,
  DeletedWork,
  Profile,
} from "@/lib/api/query";
import type { DeletedSetup, SaveProfileRequest } from "@/lib/api/shapes";
import type { ShownWork } from "@/lib/profile-shown";
import type { SetupCardView } from "@/lib/setups";

export type ProfilePage = {
  address: string;
  all: BrowsePage | null;
  busy?: ProfilePictureKind | "featured" | "recommended";
  deleted: DeletedWork[];
  deletedSetups: DeletedSetup[];
  draft: SaveProfileRequest;
  failed: { field: string; words: string };
  feature: (ids: string[]) => void;
  filters: BrowseFilters;
  first: BrowsePage | null;
  narrowed: boolean;
  picture: (kind: ProfilePictureKind, file: File | null) => void;
  profile: Profile;
  recommend: (id: string, on: boolean) => void;
  setProfile: (change: (now: Profile) => Profile) => void;
  setups: SetupCardView[];
  showcase: ShownWork[];
  updated: Record<string, string>;
  write: (part: Partial<SaveProfileRequest>) => void;
};

const ProfileContext = createContext<ProfilePage | null>(null);
export const ProfileProvider = ProfileContext.Provider;

export function useProfile(): ProfilePage {
  const page = useContext(ProfileContext);
  if (!page) throw new Error("useProfile needs a ProfileFrame above it");
  return page;
}
