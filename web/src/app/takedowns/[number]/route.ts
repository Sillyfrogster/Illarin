import type { NextRequest } from "next/server";
import { BROWSER_MUTATION_HEADER } from "@/lib/api/browser-mutation";
import { changeRequest, decideRequest, staffAsks } from "@/lib/takedown-store";
import type { RequestChange, StaffChange } from "@/lib/takedowns";

type Context = { params: Promise<{ number: string }> };
const answer = (done: boolean) =>
  Response.json({}, { status: done ? 200 : 409 });

export async function POST(request: NextRequest, { params }: Context) {
  const { change, key }: { change: RequestChange; key: string } =
    await request.json();
  return answer(
    await changeRequest(Number((await params).number), key, change),
  );
}

export async function PUT(request: NextRequest, { params }: Context) {
  const by = await staffAsks();
  if (!by || !request.headers.has(BROWSER_MUTATION_HEADER))
    return Response.json({}, { status: 404 });
  const change: StaffChange = await request.json();
  return answer(await decideRequest(Number((await params).number), by, change));
}
