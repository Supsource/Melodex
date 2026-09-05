import { NextResponse } from "next/server";

import {
  DESKTOP_PKCE_COOKIE,
  isValidS256ChallengeParam,
  readDesktopChallengeFromCookie,
} from "@/lib/auth/desktop-cookie";
import { issueDesktopAuthCode } from "@/lib/auth/desktop-codes";
import { desktopHandoffErrorHtml, desktopHandoffHtml } from "@/lib/auth/desktop-handoff-html";
import { createClient } from "@/lib/supabase/server";

function html(body: string, status = 200, requestUrl?: string) {
  const response = new NextResponse(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
  if (requestUrl) {
    response.cookies.set(DESKTOP_PKCE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      secure: requestUrl.startsWith("https://"),
    });
  }
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const { searchParams } = url;
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookieMatch = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${DESKTOP_PKCE_COOKIE}=`));
  const cookieValue = cookieMatch
    ? decodeURIComponent(cookieMatch.slice(`${DESKTOP_PKCE_COOKIE}=`.length))
    : undefined;
  const codeChallenge =
    searchParams.get("code_challenge")?.trim() ||
    readDesktopChallengeFromCookie(cookieValue) ||
    "";
  const method = searchParams.get("code_challenge_method")?.trim() || "S256";

  if (method !== "S256" || !isValidS256ChallengeParam(codeChallenge)) {
    return html(
      desktopHandoffErrorHtml(
        "The desktop sign-in challenge is missing or invalid. Start Sign in from the Melodex Studio app again."
      ),
      400,
      request.url
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!user) {
    const login = `/login?desktop=1&source=melodex-desktop&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=${encodeURIComponent(method)}`;
    return html(
      desktopHandoffErrorHtml(
        "You are not signed in on this site in a way the desktop handoff can use. Sign in on the website, then try Sign in from Melodex Studio again.",
        login,
        "Sign in on the website"
      ),
      401,
      request.url
    );
  }

  if (!session?.access_token || !session.refresh_token) {
    return html(
      desktopHandoffErrorHtml(
        "You are signed in on the website, but the session tokens needed for the desktop app were not available. Sign out, then Sign in from Melodex Studio again."
      ),
      400,
      request.url
    );
  }

  let accessToken = session.access_token;
  let refreshToken = session.refresh_token;
  let expiresAt = session.expires_at;
  const { data: rotated } = await supabase.auth.refreshSession();
  if (rotated.session?.access_token && rotated.session.refresh_token) {
    accessToken = rotated.session.access_token;
    refreshToken = rotated.session.refresh_token;
    expiresAt = rotated.session.expires_at;
  }

  try {
    const { code } = await issueDesktopAuthCode({
      userId: user.id,
      codeChallenge,
      tokens: {
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
      },
    });
    return html(desktopHandoffHtml(code), 200, request.url);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return html(
      desktopHandoffErrorHtml(
        `Desktop authorization could not be created (${detail}). Confirm DESKTOP_AUTH_ENCRYPTION_KEY, SUPABASE_SERVICE_ROLE_KEY, and the billing migration are set on the website host.`
      ),
      500,
      request.url
    );
  }
}
