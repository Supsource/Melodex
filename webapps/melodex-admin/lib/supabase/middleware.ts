import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isAdminUser } from "@/lib/auth/is-admin";
import { getSupabaseEnv } from "./env";

export async function updateSession(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const path = pathname.replace(/\/+$/, "") || "/";

  if (
    searchParams.has("code") &&
    !searchParams.has("code_challenge") &&
    path !== "/auth/callback"
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }

  const config = getSupabaseEnv();
  if (!config) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    return supabaseResponse;
  }

  const isLoginRoute = path === "/login";
  const isAuthCallback = path === "/auth/callback";
  const isPublic = isLoginRoute || isAuthCallback;

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (user && !isAdminUser(user) && !isLoginRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "error=forbidden";
    return NextResponse.redirect(url);
  }

  if (isLoginRoute && user && isAdminUser(user)) {
    const next = searchParams.get("next") ?? "/dashboard";
    const safeNext =
      next.startsWith("/") && !next.startsWith("//") && next !== "/login"
        ? next
        : "/dashboard";
    return NextResponse.redirect(new URL(safeNext, request.url));
  }

  return supabaseResponse;
}
