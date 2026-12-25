import type { NextRequest } from "next/server";
import { showSetupsOn, whoAsks } from "@/lib/setup-store";
import { ownsWork } from "@/lib/setup-view";

export async function POST(request: NextRequest) {
  const cookie = request.headers.get("cookie") ?? "";
  const { off, work }: { off: boolean; work: string } = await request.json();
  if (!(await whoAsks()) || !(await ownsWork(work, cookie)))
    return Response.json({}, { status: 404 });
  await showSetupsOn(work, !off);
  return Response.json({});
}
