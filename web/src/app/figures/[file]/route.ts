import { readFile } from "node:fs/promises";
import { FIGURES } from "@/lib/read-figure";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  if (!FIGURES || !/^[\w-]+\.webp$/.test(file))
    return new Response(null, { status: 404 });
  const picture = await readFile(`${FIGURES}/${file}`).catch(() => null);
  if (!picture) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(picture), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "no-cache" },
  });
}
