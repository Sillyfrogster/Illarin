import { expect, test } from "bun:test";
import { canSendWork } from "@/lib/work-send";

test("a published work can be sent unless it is taken down, and a draft only by its owner", () => {
  const takedown = {
    reason: "Copyright report under review",
    actor: "night.staff",
    at: "2026-09-14T09:00:00Z",
  };
  expect(canSendWork({ isOwner: false, lifecycle: "published" })).toBe(true);
  expect(canSendWork({ isOwner: true, lifecycle: "published", takedown })).toBe(
    false,
  );
  expect(canSendWork({ isOwner: false, lifecycle: "draft" })).toBe(false);
  expect(canSendWork({ isOwner: true, lifecycle: "draft" })).toBe(true);
});
