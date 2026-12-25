import type { NextRequest } from "next/server";
import { changeSetup, whoAsks } from "@/lib/setup-store";
import { ownsWork } from "@/lib/setup-view";
import type { SetupChange } from "@/lib/setups";

const STATUS: Record<string, number> = {
  done: 200,
  full: 409,
  missing: 404,
  short: 422,
};

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const who = await whoAsks();
  if (!who) return Response.json({}, { status: 401 });
  const change: SetupChange = await request.json();
  const cookie = request.headers.get("cookie") ?? "";
  if (change.act === "hide" && !(await ownsWork(change.work, cookie)))
    return Response.json({}, { status: 404 });
  const answer = await changeSetup((await params).id, who, change);
  return Response.json({ answer }, { status: STATUS[answer] });
}
