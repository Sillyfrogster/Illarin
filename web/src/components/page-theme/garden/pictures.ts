const AHEAD = 4;
const files = new Map<string, Promise<Blob>>();

function file(name: string): Promise<Blob> {
  const known = files.get(name);
  if (known) return known;
  const coming = fetch(`${self.location.origin}/garden/${name}`).then(
    (answer) => {
      if (!answer.ok) throw new Error(`${name} is missing.`);
      return answer.blob();
    },
  );
  coming.catch(() => files.delete(name));
  files.set(name, coming);
  return coming;
}

export const fetchPictures = (names: Iterable<string>) =>
  Promise.all([...names].map(file));

// the colors under see-through pixels are kept, because they hold measures
export const picture = async (name: string): Promise<ImageBitmap> =>
  createImageBitmap(await file(name), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });

export async function* pictures(names: string[]) {
  const coming: Promise<ImageBitmap>[] = [];
  let given = 0;
  try {
    for (; given < names.length; given += 1) {
      while (coming.length < Math.min(names.length, given + AHEAD))
        coming.push(picture(names[coming.length]));
      yield await coming[given];
    }
  } finally {
    for (const one of coming.slice(given + 1))
      one.then(
        (left) => left.close(),
        () => {},
      );
  }
}
