import { expect, test } from "bun:test";
import type { WorkConnectedApp } from "@/lib/api/query";
import { canSendWork, mainAction } from "@/lib/work-send";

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

test("a work with no downloads is sent to the linked app", () => {
  const app = {
    appName: "Lumiverse",
    canReceive: true,
  } as WorkConnectedApp;
  const forApp = {
    format: "preset_lumiverse",
    id: "lumiverse",
    label: "Lumiverse",
  };
  expect(
    mainAction({
      connected: [app],
      downloads: [],
      forApp,
      readerApp: "sillytavern",
    }),
  ).toEqual({ kind: "send", app });
});
