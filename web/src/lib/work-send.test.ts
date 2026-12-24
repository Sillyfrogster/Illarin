import { expect, test } from "bun:test";
import { canSendWork } from "@/lib/work-send";

test("only a published work that staff have not taken down can be sent to an installation", () => {
  const takedown = {
    reason: "Copyright report under review",
    actor: "night.staff",
    at: "2026-09-14T09:00:00Z",
  };
  expect(canSendWork({ lifecycle: "published" })).toBe(true);
  expect(canSendWork({ lifecycle: "published", takedown })).toBe(false);
  expect(canSendWork({ lifecycle: "draft" })).toBe(false);
});
