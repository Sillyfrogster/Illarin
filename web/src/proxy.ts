import { type NextRequest, NextResponse } from "next/server";
import { routeRequest } from "@/lib/origin-routing";
import { NONCE_HEADER, pagePolicy } from "@/lib/page-policy";
import {
  fetchUnpublishedPost,
  UNPUBLISHED_HEADER,
  UNPUBLISHED_ROUTE,
} from "@/lib/post-unpublishing";

export const config = { matcher: ["/((?!_next/|api/).*)"] };

export async function proxy(request: NextRequest) {
  const route = await routeRequest(
    request.nextUrl.pathname,
    fetchUnpublishedPost,
  );
  if (route.kind === "redirect") return NextResponse.redirect(route.to, 308);

  const nonce = crypto.randomUUID();
  const policy = pagePolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set(NONCE_HEADER, nonce);
  headers.set("Content-Security-Policy", policy);
  let response = NextResponse.next({ request: { headers } });
  if (route.kind === "unpublished") {
    headers.set(UNPUBLISHED_HEADER, route.slug);
    response = NextResponse.rewrite(new URL(UNPUBLISHED_ROUTE, request.url), {
      request: { headers },
      status: 410,
    });
  }
  response.headers.set("Content-Security-Policy", policy);
  return response;
}
