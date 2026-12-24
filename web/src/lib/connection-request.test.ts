import { expect, test } from "bun:test";
import { isSafeLoopbackRedirect } from "./connection-request";

test("opens a callback on the reader's own machine", () => {
  expect(isSafeLoopbackRedirect("http://127.0.0.1:8080/done?code=abc")).toBe(
    true,
  );
  expect(isSafeLoopbackRedirect("http://[::1]:49152/callback")).toBe(true);
});

test("refuses a callback that leaves the reader's own machine", () => {
  expect(isSafeLoopbackRedirect("http://example.com:8080/done")).toBe(false);
  expect(isSafeLoopbackRedirect("https://127.0.0.1:8080/done")).toBe(false);
  expect(isSafeLoopbackRedirect("http://127.0.0.1.example.com/done")).toBe(
    false,
  );
});

test("refuses a callback carrying credentials, a fragment or no port", () => {
  expect(isSafeLoopbackRedirect("http://user:pass@127.0.0.1:8080/done")).toBe(
    false,
  );
  expect(isSafeLoopbackRedirect("http://127.0.0.1:8080/done#token")).toBe(
    false,
  );
  expect(isSafeLoopbackRedirect("http://127.0.0.1/done")).toBe(false);
  expect(isSafeLoopbackRedirect("http://127.0.0.1:99999/done")).toBe(false);
});

test("refuses anything that is not a callback address at all", () => {
  expect(isSafeLoopbackRedirect("javascript:alert(1)")).toBe(false);
  expect(isSafeLoopbackRedirect("")).toBe(false);
});
