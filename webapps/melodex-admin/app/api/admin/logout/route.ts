import { NextResponse } from "next/server";

import { ADMIN_COOKIE, adminCookieOptions } from "@/lib/auth/session";

export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL("/login", request.url), 303);
  response.cookies.set(ADMIN_COOKIE, "", adminCookieOptions(0));
  return response;
}
