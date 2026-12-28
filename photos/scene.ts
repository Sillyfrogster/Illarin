export const face = (name: string) =>
  new File([Bun.file(`${import.meta.dir}/faces/${name}.jpg`)], "face.jpg", {
    type: "image/jpeg",
  });

export const PERSON = { name: "Ash", face: "ash" };

export const CHARACTER = {
  name: "Selene",
  face: "selene",
  description: "A made-up night librarian.",
  personality: "Dry, patient and fond of a puzzle.",
  creator: "Sample",
  tags: ["mystery", "library", "slow burn"],
  first_mes: `*The library closed at midnight. Selene has the only key, and it is ten past.*

"You're late," *she says without looking up from the page.* "I kept the lamp on anyway."`,
};

export const OTHERS = [
  {
    name: "Harrow Keep",
    face: "keep",
    first_mes: "*The gate is open. It is never open.*",
  },
  {
    name: "Neon Row",
    face: "row",
    first_mes: "*Rain, and a sign that has spelled your name wrong.*",
  },
  {
    name: "The Empty Hall",
    face: "hall",
    first_mes: "*Your footsteps come back a moment too late.*",
  },
  {
    name: "The Writing Room",
    face: "room",
    first_mes: "*The ink on the last page is still wet.*",
  },
];

export const REPLY = "Page ninety.";
export const LAST = "Which way to the bell tower?";
export const TALK = [
  {
    is_user: true,
    name: PERSON.name,
    content: `*I shake the rain off my coat.* "Did you find it?"`,
  },
  {
    is_user: false,
    name: CHARACTER.name,
    content: `*She turns the book around and slides it across the desk.*

"${REPLY} **Someone** has been writing in the margins." *Her finger stops under a line of blue ink.* "And they took a few things with them."

She counts them off:

- the map of the old harbor
- the key to the bell tower
- a bookmark, which was mine

> *Whoever returns the key may keep the map.*

"That part is new," *she adds, and finally smiles.* "It wasn't here yesterday."`,
  },
  {
    is_user: true,
    name: PERSON.name,
    content: `"Then we start with the key. ${LAST}"`,
  },
];
