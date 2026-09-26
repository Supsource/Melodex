import { NextResponse } from "next/server";

import { isSafeInternalPath } from "@/lib/auth/paths";
import {
  ADMIN_COOKIE,
  adminConfig,
  adminCookieOptions,
  createSessionValue,
  credentialsMatch,
} from "@/lib/auth/session";

export async function POST(request: Request) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const next = String(form.get("next") ?? "/dashboard");
  const safeNext = isSafeInternalPath(next) && next !== "/login" ? next : "/dashboard";
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", safeNext);

  if (!adminConfig()) {
    loginUrl.searchParams.set("error", "unconfigured");
    return NextResponse.redirect(loginUrl, 303);
  }
  if (!(await credentialsMatch(email, password))) {
    loginUrl.searchParams.set("error", "invalid");
    return NextResponse.redirect(loginUrl, 303);
  }
  const token = await createSessionValue();
  if (!token) {
    loginUrl.searchParams.set("error", "unconfigured");
    return NextResponse.redirect(loginUrl, 303);
  }
  const response = NextResponse.redirect(new URL(safeNext, request.url), 303);
  response.cookies.set(ADMIN_COOKIE, token, adminCookieOptions());
  return response;
}
