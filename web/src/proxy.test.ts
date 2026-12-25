import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

test("a page may run only the scripts this answer names", async () => {
  const open = async () =>
    (await proxy(new NextRequest("http://illarin.test/browse"))).headers.get(
      "Content-Security-Policy",
    ) ?? "";
  const [first, second] = [await open(), await open()];
  const scripts = first.match(/script-src [^;]*/)?.[0] ?? "";

  expect(scripts).toContain("'nonce-");
  expect(scripts).not.toContain("unsafe");
  expect(first).toContain("default-src 'self'");
  expect(first).toContain("frame-ancestors 'none'");
  expect(second).not.toBe(first);
});
