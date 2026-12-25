import { expect, test } from "bun:test";
import type { WorkListParams } from "@/lib/api/query";
import { buildSitemap } from "./sitemap";

test("sitemap asks for the listing a stranger sees, adult works and packs included", async () => {
  const requests: WorkListParams[] = [];

  await buildSitemap(async (params) => {
    requests.push(params);
    return { items: [], nextCursor: undefined };
  });

  expect(requests).toEqual([
    {
      app: "any",
      limit: 24,
      nsfw: "shown",
      before: undefined,
      beforeId: undefined,
    },
  ]);
});
