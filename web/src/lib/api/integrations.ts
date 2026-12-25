import { ask } from "./request";
import type { DiscordChannel } from "./shapes";

export function readDiscordChannel(signal?: AbortSignal) {
  return ask<DiscordChannel>("GET", "/account/discord-channel", { signal });
}
