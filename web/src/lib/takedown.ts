import type { WorkTakedown } from "./api/shapes";

export const takedownPath = ({ id, type }: { id: string; type: string }) =>
  `/${type === "setup" ? "setups" : "works"}/${id}/takedown`;

// a creator can still fix a taken-down work until staff say no for good
export const isFrozen = (work: { takedown?: WorkTakedown }) =>
  work.takedown?.step === "final";
