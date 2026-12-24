import { expect, test } from "bun:test";
import { isSafeAddress } from "./post-link";

test("only an https or mailto address is safe", () => {
  expect(isSafeAddress("https://example.com/notes")).toBe(true);
  expect(isSafeAddress("mailto:someone@example.com")).toBe(true);
  expect(isSafeAddress("javascript:alert(1)")).toBe(false);
  expect(isSafeAddress("data:text/html,<b>x</b>")).toBe(false);
  expect(isSafeAddress("http://example.com")).toBe(false);
  expect(isSafeAddress("https://")).toBe(false);
  expect(isSafeAddress("https://exa mple.com")).toBe(false);
});
