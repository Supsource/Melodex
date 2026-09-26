export const ADMIN_COOKIE = "melodex_admin_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export type AdminConfig = {
  email: string;
  password: string;
  secret: string;
};

export function adminConfig(): AdminConfig | null {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? "";
  const password = process.env.ADMIN_PASSWORD ?? "";
  const secret = process.env.ADMIN_SESSION_SECRET?.trim() ?? "";
  if (!email || !password || !secret) return null;
  return { email, password, secret };
}

export function adminCookieOptions(maxAge = MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function createSessionValue(): Promise<string | null> {
  const config = adminConfig();
  if (!config) return null;
  const exp = Date.now() + MAX_AGE_SECONDS * 1000;
  const payload = `v1.${exp}`;
  const sig = await hmac(payload, config.secret);
  return `${payload}.${sig}`;
}

export async function verifySessionValue(token: string | undefined | null): Promise<boolean> {
  const config = adminConfig();
  if (!config || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [version, expRaw, sig] = parts;
  if (version !== "v1" || !expRaw || !sig) return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  const expected = await hmac(`${version}.${expRaw}`, config.secret);
  return timingEqual(expected, sig);
}

export async function credentialsMatch(email: string, password: string): Promise<boolean> {
  const config = adminConfig();
  if (!config) return false;
  const emailOk = await digestEqual(email.trim().toLowerCase(), config.email);
  const passwordOk = await digestEqual(password, config.password);
  return emailOk && passwordOk;
}

async function hmac(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return hex(new Uint8Array(sig));
}

async function digestEqual(input: string, expected: string): Promise<boolean> {
  const [left, right] = await Promise.all([digest(input), digest(expected)]);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

async function digest(value: string): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return new Uint8Array(buf);
}

function timingEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
