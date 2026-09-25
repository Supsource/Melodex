import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { isAbsoluteUrl } from "@/lib/auth/paths";
import {
  clearPostLoginCookie,
  POST_LOGIN_COOKIE,
  resolveCallbackNext,
} from "@/lib/auth/post-login-cookie";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const { searchParams, origin, host } = url;
  const code = searchParams.get("code");
  const secure = url.protocol === "https:";
  const cookieStore = await cookies();
  const next = resolveCallbackNext(searchParams, cookieStore.get(POST_LOGIN_COOKIE)?.value);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const response = NextResponse.redirect(isAbsoluteUrl(next) ? next : `${origin}${next}`);
      clearPostLoginCookie(response, host, secure);
      return response;
    }
  }

  const failed = NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  clearPostLoginCookie(failed, host, secure);
  return failed;
}
