/**
 * Next.js 16 Proxy — replaces the deprecated middleware.ts.
 *
 * Handles:
 * 1. Session refresh for all routes
 * 2. Auth protection for /app/* and /admin/* routes
 * 3. OAuth code redirect catch
 */
import { type NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico, sitemap.xml, robots.txt (metadata)
     * - Files with extensions (images, videos, etc.)
     */
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4|webm)$).*)",
  ],
};
