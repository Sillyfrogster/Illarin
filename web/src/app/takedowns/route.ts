import type { NextRequest } from "next/server";
import {
  keepsTakedowns,
  placeAt,
  sendRequest,
  staffAsks,
  staffRequests,
} from "@/lib/takedown-store";
import type { NewRequest } from "@/lib/takedowns";

export async function GET(request: NextRequest) {
  const link = request.nextUrl.searchParams.get("link");
  if (link !== null) return Response.json({ place: await placeAt(link) });
  if (!(await staffAsks())) return Response.json({}, { status: 404 });
  return Response.json({ requests: await staffRequests() });
}

export async function POST(request: NextRequest) {
  if (!keepsTakedowns) return Response.json({}, { status: 503 });
  const sent: NewRequest = await request.json();
  const answer = await sendRequest(sent);
  return answer === "often"
    ? Response.json({}, { status: 429 })
    : Response.json(answer);
}
