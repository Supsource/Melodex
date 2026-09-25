import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isPlaygroundPublicPath, loginRedirectUrl } from "@/lib/auth/public-paths";
import { isSafeInternalPath } from "@/lib/auth/paths";
import { authCookieOptionsForHost, mergeAuthCookieOptions } from "@/lib/auth/cookie-options";

import { getSupabaseEnv } from "./env";

export async function updateSession(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const path = pathname.replace(/\/+$/, "") || "/";

  if (searchParams.has("code") && !searchParams.has("code_challenge") && path !== "/auth/callback") {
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
          supabaseResponse.cookies.set(
            name,
            value,
            mergeAuthCookieOptions(
              options,
              authCookieOptionsForHost(request.nextUrl.host, request.nextUrl.protocol === "https:")
            )
          );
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
  if (isLoginRoute && user) {
    const next = searchParams.get("next") ?? "/";
    const safeNext = isSafeInternalPath(next) ? next : "/";
    return NextResponse.redirect(new URL(safeNext, request.url));
  }

  if (!user && !isPlaygroundPublicPath(path)) {
    return NextResponse.redirect(loginRedirectUrl(request.nextUrl, path));
  }

  return supabaseResponse;
}
