import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { GET as workCard } from "@/app/(site)/a/[id]/card.png/route";

const id = "0f6b7a4c-3d21-4a5e-9c8b-1f2e3d4c5b6a";
const request = new Request("http://localhost/card.png?nsfw=shown", {
  headers: { cookie: "session=owner" },
});
const work = {
  name: "The archivist",
  type: "character",
  creator: "midnight.archive",
  blurb: "Keeps a record of every visitor.",
  lifecycle: "published",
  isNsfw: true,
  media: [
    {
      isCover: true,
      detailUrl: "/media/cover/detail_blurred/2",
      width: 600,
      height: 900,
    },
  ],
};
const image = await readFile("public/site-card.png");
const originalFetch = globalThis.fetch;
const fetchSpy = spyOn(globalThis, "fetch");
afterEach(() => fetchSpy.mockReset());
afterAll(() => fetchSpy.mockRestore());

function publicData(data: unknown) {
  const paths: string[] = [];
  const serve: typeof fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (!["http:", "https:"].includes(url.protocol))
        return originalFetch(input, init);
      const path = url.pathname;
      if (path.startsWith("/fonts/") || path.startsWith("/brand/")) {
        return new Response(await readFile(`public${path}`));
      }
      paths.push(path);
      expect(new Headers(init?.headers).has("cookie")).toBe(false);
      return path.startsWith("/media/")
        ? new Response(image, { headers: { "content-type": "image/png" } })
        : Response.json(data, { status: data ? 200 : 404 });
    },
    { preconnect: originalFetch.preconnect },
  );
  fetchSpy.mockImplementation(serve);
  return paths;
}

async function expectCard(response: Response) {
  expect(response.headers.get("cache-control")).toBe("public, max-age=300");
  expect(response.headers.get("content-type")).toBe("image/png");
  const bytes = Buffer.from(await response.arrayBuffer());
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  return bytes;
}

test("a work card reads public blurred media even with an owner's cookie and shown preference", async () => {
  const paths = publicData(work);
  await expectCard(
    await workCard(request, { params: Promise.resolve({ id }) }),
  );
  expect(paths).toEqual([`/v1/works/${id}`, "/media/cover/detail_blurred/2"]);
});

test("drafts and taken-down works refuse a card before reading artwork", async () => {
  for (const refused of [
    { ...work, lifecycle: "draft" },
    { ...work, takedown: { reason: "Removed" } },
    null,
  ]) {
    const paths = publicData(refused);
    await expect(
      workCard(request, { params: Promise.resolve({ id }) }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(paths).toEqual([`/v1/works/${id}`]);
  }
});
