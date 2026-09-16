/** Ports the desktop app binds for the browser → app handoff. Keep in sync with src/main/services/authLoopback.ts */
export const DESKTOP_AUTH_LOOPBACK_PORTS = [47821, 47822, 47823] as const;
export const DESKTOP_AUTH_LOOPBACK_PATH = "/melodex-auth";

export function desktopAuthLoopbackHref(code: string, port: number): string {
  const params = new URLSearchParams({ code });
  return `http://127.0.0.1:${port}${DESKTOP_AUTH_LOOPBACK_PATH}?${params.toString()}`;
}
