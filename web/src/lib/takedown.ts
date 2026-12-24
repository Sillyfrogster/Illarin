import type { WorkTakedown } from "./api/shapes";

// a creator can still fix a taken-down work until staff say no for good
export const isFrozen = (work: { takedown?: WorkTakedown }) =>
  work.takedown?.step === "final";
