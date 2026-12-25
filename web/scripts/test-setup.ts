import { mock } from "bun:test";

// Next supplies this module itself, so bun can't find it
mock.module("server-only", () => ({}));
