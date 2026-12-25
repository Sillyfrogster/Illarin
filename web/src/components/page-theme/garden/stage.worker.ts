import { type Asked, runStages } from "./stages";

const run = runStages((answer) => postMessage(answer));

addEventListener("message", ({ data }: MessageEvent<Asked>) => run(data));
postMessage({
  able: Boolean(new OffscreenCanvas(1, 1).getContext("webgl2")),
});
