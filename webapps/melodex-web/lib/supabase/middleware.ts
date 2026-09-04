import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isAdminHostname, getRequestHostname } from "@/lib/admin/domain";
import {
  DESKTOP_PKCE_COOKIE,
  desktopCompletePath,
  isValidS256ChallengeParam,
  readDesktopChallengeFromCookie,
} from "@/lib/auth/desktop-cookie";
import { getSupabaseEnv } from "./env";

function applyDesktopPkceCookie(
  response: NextResponse,
  challenge: string | null,
  requestUrl: string
) {
  if (!challenge) {
    return response;
  }
  const secure = requestUrl.startsWith("https://");
  response.cookies.set(DESKTOP_PKCE_COOKIE, challenge, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure,
  });
  return response;
}

/**
 * Refresh the Supabase session cookie and enforce auth for protected routes.
 *
 * Protected route groups:
 *   - `/app/*`  — user workspace
 *   - `/admin/*` — admin panel (internal; served via subdomain rewrite)
 */
export async function updateSession(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const path = pathname.replace(/\/+$/, "") || "/";

  const queryChallenge = searchParams.get("code_challenge")?.trim() ?? "";
  const incomingDesktop =
    searchParams.get("desktop") === "1" ||
    searchParams.get("source") === "melodex-desktop";
  const cookieChallenge = readDesktopChallengeFromCookie(
    request.cookies.get(DESKTOP_PKCE_COOKIE)?.value
  );
  const challengeToStore = isValidS256ChallengeParam(queryChallenge)
    ? queryChallenge
    : null;
  const activeChallenge = challengeToStore ?? cookieChallenge;
  const desktopHandoffFailed =
    searchParams.get("error") === "desktop_code_failed" ||
    searchParams.get("error") === "desktop_missing_challenge";

  // Supabase sometimes redirects OAuth to Site URL (/) instead of /auth/callback.
  // Do not treat PKCE `code_challenge` as an OAuth `code`.
  if (
    searchParams.has("code") &&
    !searchParams.has("code_challenge") &&
    path !== "/auth/callback" &&
    !path.startsWith("/api/")
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    const redirectResponse = NextResponse.redirect(url);
    return applyDesktopPkceCookie(redirectResponse, challengeToStore, request.url);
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
    return applyDesktopPkceCookie(supabaseResponse, challengeToStore, request.url);
  }

  const isAppRoute = path === "/app" || path.startsWith("/app/");
  const isAdminRoute = path === "/admin" || path.startsWith("/admin/");
  const isProtectedRoute = isAppRoute || isAdminRoute;
  const isLoginRoute = path === "/login";
  const isDesktopComplete = path === "/auth/desktop/complete";
  const isAuthCallback = path === "/auth/callback";

  if (
    user &&
    activeChallenge &&
    !desktopHandoffFailed &&
    !isDesktopComplete &&
    !isAuthCallback &&
    !path.startsWith("/api/") &&
    !path.startsWith("/auth/")
  ) {
    if (incomingDesktop || cookieChallenge || isLoginRoute || isAppRoute) {
      const dest = desktopCompletePath(activeChallenge);
      const redirectResponse = NextResponse.redirect(new URL(dest, request.url));
      return applyDesktopPkceCookie(redirectResponse, activeChallenge, request.url);
    }
  }

  if (isProtectedRoute && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    const redirectResponse = NextResponse.redirect(url);
    return applyDesktopPkceCookie(redirectResponse, challengeToStore, request.url);
  }

  if (isLoginRoute && user) {
    if (activeChallenge && !desktopHandoffFailed) {
      const dest = desktopCompletePath(activeChallenge);
      const redirectResponse = NextResponse.redirect(new URL(dest, request.url));
      return applyDesktopPkceCookie(redirectResponse, activeChallenge, request.url);
    }
    const defaultNext = isAdminHostname(getRequestHostname(request))
      ? "/admin"
      : "/app";
    const next = searchParams.get("next") ?? defaultNext;
    const safeNext =
      next.startsWith("/") && !next.startsWith("//") ? next : defaultNext;
    return NextResponse.redirect(new URL(safeNext, request.url));
  }

  return applyDesktopPkceCookie(supabaseResponse, challengeToStore, request.url);
}
