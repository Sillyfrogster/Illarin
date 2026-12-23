import type { BrowseType } from "@/lib/api/query";

export type HomeWork = {
  cover: string;
  creator: string;
  href: string;
  id: string;
  kind: string;
  name: string;
};

export type HomeLook = {
  creator: string;
  desktop: string;
  href: string;
  name: string;
  phone: string;
};

export type HomeWorks = {
  examples: Partial<Record<BrowseType, HomeWork[]>>;
  looks: HomeLook[];
  made?: { about: string; line?: string; work: HomeWork };
  wall: HomeWork[];
};
