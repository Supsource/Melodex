import { NextResponse } from "next/server";

import {
  DESKTOP_PKCE_COOKIE,
  isValidS256ChallengeParam,
  readDesktopChallengeFromCookie,
} from "@/lib/auth/desktop-cookie";
import { issueDesktopAuthCode } from "@/lib/auth/desktop-codes";
import { createClient } from "@/lib/supabase/server";

function clearPkceCookie(response: NextResponse, requestUrl: string) {
  response.cookies.set(DESKTOP_PKCE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: requestUrl.startsWith("https://"),
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookieMatch = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${DESKTOP_PKCE_COOKIE}=`));
  const cookieValue = cookieMatch?.slice(`${DESKTOP_PKCE_COOKIE}=`.length);
  const codeChallenge =
    searchParams.get("code_challenge")?.trim() ||
    readDesktopChallengeFromCookie(cookieValue) ||
    "";
  const method = searchParams.get("code_challenge_method")?.trim() || "S256";

  if (method !== "S256" || !isValidS256ChallengeParam(codeChallenge)) {
    return NextResponse.redirect(new URL("/login?error=desktop_missing_challenge", request.url));
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!user || !session?.access_token || !session.refresh_token) {
    const login = new URL("/login", request.url);
    login.searchParams.set("desktop", "1");
    login.searchParams.set("source", "melodex-desktop");
    login.searchParams.set("code_challenge", codeChallenge);
    login.searchParams.set("code_challenge_method", method);
    return NextResponse.redirect(login);
  }

  try {
    const { code } = await issueDesktopAuthCode({
      userId: user.id,
      codeChallenge,
      tokens: {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        expires_at: session.expires_at,
      },
    });
    const redirect = NextResponse.redirect(`melodex://auth?code=${encodeURIComponent(code)}`);
    clearPkceCookie(redirect, request.url);
    return redirect;
  } catch {
    const failed = new URL("/login", request.url);
    failed.searchParams.set("error", "desktop_code_failed");
    failed.searchParams.set("desktop", "1");
    failed.searchParams.set("code_challenge", codeChallenge);
    return NextResponse.redirect(failed);
  }
}
