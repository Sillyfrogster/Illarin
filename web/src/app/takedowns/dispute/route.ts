import type { NextRequest } from "next/server";
import { BROWSER_MUTATION_HEADER } from "@/lib/api/browser-mutation";
import { ownsWork } from "@/lib/setup-view";
import { disputeClaim } from "@/lib/takedown-store";

export async function POST(request: NextRequest) {
  const { address, name, phone, work } = await request.json();
  const cookie = request.headers.get("cookie") ?? "";
  if (
    !request.headers.has(BROWSER_MUTATION_HEADER) ||
    !(await ownsWork(work, cookie))
  )
    return Response.json({}, { status: 404 });
  const done = await disputeClaim(work, { address, name, phone });
  return Response.json({}, { status: done ? 200 : 409 });
}
