import type { ProfileLink } from "@/lib/api/query";

export const LINK_LIMIT = 6;

export const BIOGRAPHY_LIMIT = 1000;

export function addLink(links: ProfileLink[]): ProfileLink[] {
  if (links.length >= LINK_LIMIT) return links;
  return [...links, { address: "", label: "" }];
}

export function writeLink(
  links: ProfileLink[],
  index: number,
  field: keyof ProfileLink,
  value: string,
): ProfileLink[] {
  return links.map((link, position) =>
    position === index ? { ...link, [field]: value } : link,
  );
}

export function removeLink(links: ProfileLink[], index: number): ProfileLink[] {
  return links.filter((_, position) => position !== index);
}
