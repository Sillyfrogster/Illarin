import type { Choice } from "./page-view";

type Permission = { about: string; free?: boolean; name: string };
type Area = {
  about?: string;
  has: Record<string, Permission>;
  id: string;
  name: string;
};

// Lumiverse turns the free ones on at install and keeps the rest off until they are allowed
const AREAS: Area[] = [
  {
    id: "device",
    name: "Your computer",
    has: {
      native_execution: {
        name: "Run programs on your server",
        about:
          "The programs have the same access as Lumiverse itself. They can read and change files, use the network and start other programs.",
      },
      screen_capture: {
        name: "Take screenshots",
        about:
          "Only in the desktop app, once you turn screen capture on there. You pick the screen or window the first time.",
      },
      screen_recording: {
        name: "Record your screen",
        about:
          "Clips of up to two minutes. Only in the desktop app, once you turn screen capture on there.",
      },
      system_audio: {
        name: "Follow the sound your device plays",
        about:
          "It gets the loudness and pitch, not the sound itself. Lumiverse asks before it starts and shows a Stop button.",
      },
      unsafe_eval: {
        name: "Run code made while it is running",
        about:
          "This code is not in the files you install, so nobody can read it first.",
      },
    },
  },
  {
    id: "library",
    name: "Your library",
    about: "Read, add, change and delete these.",
    has: {
      characters: {
        name: "Characters",
        about: "Every character you have, and the pictures in their galleries.",
      },
      world_books: {
        name: "Lorebooks",
        about: "Every lorebook you have, and the entries in them.",
      },
      presets: { name: "Presets", about: "Every preset and its prompts." },
      personas: {
        name: "Personas",
        about: "Every persona you have, and which one is in use.",
      },
      databanks: {
        name: "Databanks",
        about: "Every databank and the documents in it.",
      },
      images: { name: "Pictures and videos", about: "Everything you stored." },
      regex_scripts: {
        name: "Regex scripts",
        about: "It reads all of yours, and changes only the ones it made.",
      },
      regex_scripts_unrestricted: {
        name: "Regex scripts it did not make",
        about: "It can change or delete any of them.",
      },
    },
  },
  {
    id: "chats",
    name: "Your chats",
    about: "Read, change and delete these.",
    has: {
      chats: { name: "Chats", about: "Every chat you have." },
      chat_mutation: {
        free: true,
        name: "Messages",
        about: "It can also add messages, and hide them from the AI.",
      },
      memories: {
        free: true,
        name: "Memories",
        about: "What Lumiverse remembers from your long chats.",
      },
    },
  },
  {
    id: "ai",
    name: "The AI",
    has: {
      generation: {
        name: "Send requests to your AI",
        about:
          "It uses the connections you set up, so your provider bills you as usual.",
      },
      interceptor: {
        name: "Change prompts before they are sent",
        about: "It sees the whole prompt, chat included.",
      },
      context_handler: {
        name: "Add to prompts",
        about: "It adds its own text while a prompt is being put together.",
      },
      macro_interceptor: {
        name: "Change macros",
        about: "It sees prompts and cards before their macros are filled in.",
      },
      generation_parameters: {
        free: true,
        name: "Change AI settings",
        about: "Such as temperature, for the replies it takes part in.",
      },
      tools: {
        free: true,
        name: "Give the AI tools",
        about: "The AI can call them while it writes.",
      },
      image_gen: {
        name: "Make pictures",
        about: "It uses the image connections you set up.",
      },
      decisions: {
        free: true,
        name: "Ask your decision models",
        about: "Small models that answer yes, no or a score.",
      },
      embeddings: {
        free: true,
        name: "Use your embedding connections",
        about: "They turn text into numbers, for searching by meaning.",
      },
      media: {
        free: true,
        name: "Work with sound and video",
        about: "Converting files, reading aloud and turning speech into text.",
      },
      "providers.embedding.register": {
        name: "Add an embedding provider",
        about: "It appears beside the ones in Lumiverse’s settings.",
      },
      "providers.tts.register": {
        name: "Add a voice provider",
        about: "It appears beside the ones in Lumiverse’s settings.",
      },
      "providers.stt.register": {
        name: "Add a speech recognition provider",
        about: "It appears beside the ones in Lumiverse’s settings.",
      },
      "providers.sidecar.register": {
        name: "Add a helper model provider",
        about: "It appears beside the ones in Lumiverse’s settings.",
      },
    },
  },
  {
    id: "internet",
    name: "The internet",
    has: {
      cors_proxy: {
        name: "Send web requests through your server",
        about: "It can reach any site, and send your data there.",
      },
      web_search: {
        name: "Search the web",
        about: "It uses the search provider you set up.",
      },
      oauth: {
        free: true,
        name: "Sign you in to other services",
        about: "Such as an account the extension needs.",
      },
      mcp_servers: {
        name: "Use your MCP servers",
        about: "It can see them, connect to them and use their tools.",
      },
      "mcp_servers.create": {
        name: "Add MCP servers",
        about: "Servers it adds do not connect by themselves.",
      },
    },
  },
  {
    id: "app",
    name: "The app",
    has: {
      ui_panels: {
        free: true,
        name: "Open panels and widgets",
        about: "You can hide them in Lumiverse.",
      },
      app_manipulation: {
        name: "Change any part of the app",
        about:
          "It can put its own interface anywhere and change your theme’s colors.",
      },
      push_notification: {
        name: "Notify you when the app is closed",
        about: "On every device you turned notifications on for.",
      },
      ephemeral_storage: {
        free: true,
        name: "Keep temporary data",
        about: "Deleted once it runs out.",
      },
      event_tracking: {
        free: true,
        name: "Keep a log of its own work",
        about: "It stays on your server.",
      },
    },
  },
];

const KNOWN = new Set(AREAS.flatMap((area) => Object.keys(area.has)));

export function permissionChoices(asked: string[]): Choice[] {
  const wanted = new Set(asked);
  const rows = AREAS.map(({ about = "", has, id, name }) => ({
    id,
    name,
    about,
    one: false,
    options: Object.entries(has).flatMap(([key, one]) =>
      wanted.has(key)
        ? [{ id: key, name: one.name, on: Boolean(one.free), about: one.about }]
        : [],
    ),
  }));
  const strange = asked.filter((one) => !KNOWN.has(one));
  return [
    ...rows,
    {
      id: "other",
      name: "Unknown",
      about: "Illarin does not know what these allow.",
      one: false,
      options: strange.map((one) => ({
        id: one,
        name: one,
        on: false,
        about: "",
      })),
    },
  ].filter((row) => row.options.length);
}

// the ones that reach past the app, into the computer it runs on
export const permissionRisks = (asked: string[]) =>
  Object.entries(AREAS[0].has).flatMap(([key, one]) =>
    asked.includes(key) ? [one.name.toLowerCase()] : [],
  );
