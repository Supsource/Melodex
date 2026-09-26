import { NextResponse, type NextRequest } from "next/server";

import { isSafeInternalPath } from "@/lib/auth/paths";
import { ADMIN_COOKIE, verifySessionValue } from "@/lib/auth/session";

export async function updateSession(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const path = pathname.replace(/\/+$/, "") || "/";
  const isLogin = path === "/login";
  const isAuthApi = path === "/api/admin/login" || path === "/api/admin/logout";
  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  const authed = await verifySessionValue(token);

  if (!authed && !isLogin && !isAuthApi) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (authed && isLogin) {
    const next = searchParams.get("next") ?? "/dashboard";
    const safe = isSafeInternalPath(next) && next !== "/login" ? next : "/dashboard";
    return NextResponse.redirect(new URL(safe, request.url));
  }

  return NextResponse.next();
}
