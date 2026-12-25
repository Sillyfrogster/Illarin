import type { NextRequest } from "next/server";
import { addSetup, keepsSetups, whoAsks } from "@/lib/setup-store";
import { setupsBy } from "@/lib/setup-view";
import type { SetupPage } from "@/lib/setups";

export async function GET(request: NextRequest) {
  const who = await whoAsks();
  if (!who) return Response.json({ items: [] }, { status: 401 });
  const cookie = request.headers.get("cookie") ?? "";
  const adding = request.nextUrl.searchParams.get("work") ?? undefined;
  return Response.json({ items: await setupsBy(who, cookie, who, adding) });
}

export async function POST(request: NextRequest) {
  const who = await whoAsks();
  if (!who) return Response.json({}, { status: 401 });
  if (!keepsSetups) return Response.json({}, { status: 503 });
  const page: SetupPage = await request.json();
  return Response.json({ id: await addSetup(who, page) });
}
