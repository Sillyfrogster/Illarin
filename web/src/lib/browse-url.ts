import type { BrowseFilters, BrowseSort } from "./api/query";
import { isWorkType } from "./work-types";

const SORTS: readonly BrowseSort[] = ["recent", "downloads", "match"];

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

// the order a list takes when the reader has not picked one
export function usualSort(filters: BrowseFilters): BrowseSort {
  return filters.q ? "match" : "recent";
}

export function readBrowseFilters(
  values: Record<string, string | string[] | undefined>,
): BrowseFilters {
  const requestedType = first(values.type) ?? first(values.kind);
  const tags = [values.tag ?? []].flat().filter(Boolean);
  const filters: BrowseFilters = {
    type: isWorkType(requestedType) ? requestedType : undefined,
    q: first(values.q) || undefined,
    tag: tags.length ? tags : undefined,
  };
  const sort = SORTS.find((one) => one === first(values.sort));
  return {
    ...filters,
    sort:
      sort === usualSort(filters) || (sort === "match" && !filters.q)
        ? undefined
        : sort,
  };
}

export function buildBrowseHref(filters: BrowseFilters, basePath = "/browse") {
  const params = new URLSearchParams();
  if (filters.type) params.set("type", filters.type);
  if (filters.q) params.set("q", filters.q);
  for (const tag of filters.tag ?? []) params.append("tag", tag);
  if (filters.sort && filters.sort !== usualSort(filters))
    params.set("sort", filters.sort);
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function tagHref(tag: string) {
  return buildBrowseHref({ tag: [tag] });
}

export function toggleTag(filters: BrowseFilters, tag: string): BrowseFilters {
  const held = filters.tag ?? [];
  const tags = held.includes(tag)
    ? held.filter((one) => one !== tag)
    : [...held, tag];
  return { ...filters, tag: tags.length ? tags : undefined };
}
