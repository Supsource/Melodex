import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  DESKTOP_PKCE_COOKIE,
  desktopCompletePath,
  isValidS256ChallengeParam,
  readDesktopChallengeFromCookie,
} from "@/lib/auth/desktop-cookie";
import { isAbsoluteUrl, postLoginPath, resolvePostLoginTarget } from "@/lib/auth/paths";
import { authCookieOptionsForHost, mergeAuthCookieOptions } from "@/lib/auth/cookie-options";
import { writePostLoginCookie } from "@/lib/auth/post-login-cookie";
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

function attachFlowCookies(
  response: NextResponse,
  request: NextRequest,
  challenge: string | null
) {
  applyDesktopPkceCookie(response, challenge, request.url);
  const path = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  if (path === "/login") {
    writePostLoginCookie(
      response,
      request.nextUrl.host,
      request.nextUrl.protocol === "https:",
      postLoginPath(request.nextUrl.searchParams)
    );
  }
  return response;
}

/**
 * Refresh the Supabase session cookie and enforce auth for protected routes.
 *
 * Protected route groups:
 *   - `/app/*`  — user workspace
 */
export async function updateSession(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const path = pathname.replace(/\/+$/, "") || "/";

  if (path.startsWith("/api/auth/desktop/")) {
    return NextResponse.next({ request });
  }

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
    return attachFlowCookies(redirectResponse, request, challengeToStore);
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
    return attachFlowCookies(supabaseResponse, request, challengeToStore);
  }

  const isAppRoute = path === "/app" || path.startsWith("/app/");
  const isProtectedRoute = isAppRoute;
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
      return attachFlowCookies(redirectResponse, request, activeChallenge);
    }
  }

  if (isProtectedRoute && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    const redirectResponse = NextResponse.redirect(url);
    writePostLoginCookie(
      redirectResponse,
      request.nextUrl.host,
      request.nextUrl.protocol === "https:",
      pathname
    );
    return attachFlowCookies(redirectResponse, request, challengeToStore);
  }

  if (isLoginRoute && user) {
    if (activeChallenge && !desktopHandoffFailed) {
      const dest = desktopCompletePath(activeChallenge);
      const redirectResponse = NextResponse.redirect(new URL(dest, request.url));
      return attachFlowCookies(redirectResponse, request, activeChallenge);
    }
    const dest = resolvePostLoginTarget(searchParams.get("next") ?? "/app");
    if (isAbsoluteUrl(dest)) {
      return NextResponse.redirect(dest);
    }
    const safeNext = dest.startsWith("/") && !dest.startsWith("//") ? dest : "/app";
    return NextResponse.redirect(new URL(safeNext, request.url));
  }

  return attachFlowCookies(supabaseResponse, request, challengeToStore);
}
