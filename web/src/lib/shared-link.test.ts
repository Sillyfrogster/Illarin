import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { GET as card } from "@/app/(site)/a/[id]/card.jpg/route";
import { GET as discord } from "@/app/(site)/a/[id]/discord.json/route";
import { discordCard } from "./discord-card";

const id = "0f6b7a4c-3d21-4a5e-9c8b-1f2e3d4c5b6a";
const params = Promise.resolve({ id });
const request = new Request("http://localhost/card.jpg?nsfw=shown", {
  headers: { cookie: "session=owner" },
});
const work = {
  id,
  name: "The archivist",
  type: "character",
  creator: "midnight.archive",
  blurb: "Keeps a record of every visitor.",
  lifecycle: "published",
  isNsfw: true,
  downloadCount: 4,
  allowedApps: [],
  appFormats: [],
  blocks: [],
  media: [
    {
      isCover: true,
      detailUrl: "/media/cover/detail_blurred/2",
      width: 600,
      height: 900,
    },
  ],
};
const cover = await readFile("public/brand/icon-512.png");
const originalFetch = globalThis.fetch;
const fetchSpy = spyOn(globalThis, "fetch");
afterEach(() => fetchSpy.mockReset());
afterAll(() => fetchSpy.mockRestore());

function publicData(data: unknown) {
  const paths = new Set<string>();
  const serve: typeof fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (!["http:", "https:"].includes(url.protocol))
        return originalFetch(input, init);
      paths.add(url.pathname);
      expect(new Headers(init?.headers).has("cookie")).toBe(false);
      if (url.pathname.startsWith("/media/"))
        return new Response(new Uint8Array(cover));
      const found = url.pathname === `/v1/works/${id}` ? data : null;
      return Response.json(found, { status: found ? 200 : 404 });
    },
    { preconnect: originalFetch.preconnect },
  );
  fetchSpy.mockImplementation(serve);
  return paths;
}

test("an adult work's link reads only its blurred cover, even with the owner's cookie", async () => {
  const paths = publicData(work);
  const answer = await card(request, { params });
  expect(answer.status).toBe(200);
  expect([...paths].filter((path) => path.startsWith("/media/"))).toEqual([
    "/media/cover/detail_blurred/2",
  ]);
  const bytes = Buffer.from(await answer.arrayBuffer());
  expect(bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff");
});

test("a draft, taken-down or missing work's link shows nothing and reads no picture", async () => {
  for (const refused of [
    { ...work, lifecycle: "draft" },
    { ...work, takedown: { reason: "Removed" } },
    null,
  ]) {
    const paths = publicData(refused);
    expect((await card(request, { params })).status).toBe(404);
    expect((await discord(request, { params })).status).toBe(404);
    expect([...paths]).toEqual([`/v1/works/${id}`]);
  }
});

test("a Discord card shows a creator's marks as written and never outgrows Discord's limit", () => {
  const long = "[free](https://example.test) **now** ".repeat(30);
  const words = {
    about: long,
    buttons: [{ label: "Open character", url: "https://example.test/a" }],
    color: "#b89aff",
    line: long,
    links: Array.from({ length: 8 }, () => ({
      label: long.slice(0, 80),
      url: "https://example.test/a/0f6b7a4c-3d21-4a5e-9c8b-1f2e3d4c5b6a/name",
    })),
    picture: { alt: "Name", url: "https://example.test/card.jpg" },
  };
  expect(
    Buffer.byteLength(JSON.stringify(discordCard(words))),
  ).toBeLessThanOrEqual(3000);
  const said = JSON.stringify(
    discordCard({ ...words, about: "**a** [b](c)", line: "", links: [] }),
  );
  expect(JSON.parse(said).component.components[1].content).toBe(
    "\\*\\*a\\*\\* \\[b\\]\\(c\\)",
  );
});
