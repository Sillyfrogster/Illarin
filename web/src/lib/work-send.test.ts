import { expect, test } from "bun:test";
import { canSendWork } from "@/lib/work-send";

test("taken-down works and others' drafts cannot be sent", () => {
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
