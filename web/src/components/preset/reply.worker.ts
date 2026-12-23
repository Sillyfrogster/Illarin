import { drawReplies, type Written } from "@/lib/replies";

addEventListener("message", ({ data }: MessageEvent<Written>) => {
  drawReplies(data, (one) => postMessage(one));
  postMessage("done");
});
