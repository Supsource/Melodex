import { decryptUtf8, encryptUtf8 } from "@/lib/crypto/aes-gcm";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  codeChallengeS256,
  generateDesktopAuthCode,
  hashDesktopAuthCode,
  isValidS256Challenge,
  verifyS256Challenge,
} from "./pkce";

export const DESKTOP_CODE_TTL_MS = 90_000;

export type DesktopSessionTokens = {
  access_token: string;
  refresh_token: string;
  expires_at?: number | null;
};

function encryptionSecret(): string {
  const secret = process.env.DESKTOP_AUTH_ENCRYPTION_KEY?.trim();
  if (!secret) {
    throw new Error("Missing DESKTOP_AUTH_ENCRYPTION_KEY");
  }
  return secret;
}

export async function issueDesktopAuthCode(params: {
  userId: string;
  codeChallenge: string;
  tokens: DesktopSessionTokens;
}): Promise<{ code: string; expiresAt: Date }> {
  if (!isValidS256Challenge(params.codeChallenge)) {
    throw new Error("Invalid PKCE challenge");
  }
  if (!params.tokens.access_token || !params.tokens.refresh_token) {
    throw new Error("Missing session tokens");
  }

  const code = generateDesktopAuthCode();
  const codeHash = hashDesktopAuthCode(code);
  const expiresAt = new Date(Date.now() + DESKTOP_CODE_TTL_MS);
  const ciphertext = encryptUtf8(JSON.stringify(params.tokens), encryptionSecret());
  const admin = createAdminClient();

  const { error } = await admin.from("desktop_auth_codes").insert({
    code_hash: codeHash,
    code_challenge: params.codeChallenge,
    user_id: params.userId,
    token_ciphertext: ciphertext,
    expires_at: expiresAt.toISOString(),
  });

  if (error) {
    throw new Error("Failed to issue desktop authorization code");
  }

  return { code, expiresAt };
}

export type ExchangeFailReason = "invalid" | "expired" | "replay" | "verifier" | "pending";

export type ExchangeResult =
  | { ok: true; tokens: DesktopSessionTokens }
  | { ok: false; reason: ExchangeFailReason };

export async function exchangeDesktopAuthCode(params: {
  code: string;
  codeVerifier: string;
}): Promise<ExchangeResult> {
  const code = params.code.trim();
  const verifier = params.codeVerifier.trim();
  if (!code || !verifier) {
    return { ok: false, reason: "invalid" };
  }

  const codeHash = hashDesktopAuthCode(code);
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const { data: row, error } = await admin
    .from("desktop_auth_codes")
    .select("id, code_challenge, token_ciphertext, expires_at, used_at")
    .eq("code_hash", codeHash)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, reason: "invalid" };
  }
  if (row.used_at) {
    return { ok: false, reason: "replay" };
  }
  if (new Date(row.expires_at as string).getTime() <= Date.now()) {
    return { ok: false, reason: "expired" };
  }
  if (!verifyS256Challenge(verifier, row.code_challenge as string)) {
    return { ok: false, reason: "verifier" };
  }

  const { data: consumed, error: consumeError } = await admin
    .from("desktop_auth_codes")
    .update({
      used_at: nowIso,
      token_ciphertext: "",
    })
    .eq("id", row.id)
    .is("used_at", null)
    .select("id")
    .maybeSingle();

  if (consumeError || !consumed) {
    return { ok: false, reason: "replay" };
  }

  return decryptDesktopTokens(row.token_ciphertext as string);
}

export async function claimDesktopAuthByVerifier(codeVerifier: string): Promise<ExchangeResult> {
  const verifier = codeVerifier.trim();
  if (!verifier || verifier.length < 32) {
    return { ok: false, reason: "invalid" };
  }

  const challenge = codeChallengeS256(verifier);
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  const { data: row, error } = await admin
    .from("desktop_auth_codes")
    .select("id, code_challenge, token_ciphertext, expires_at, used_at")
    .eq("code_challenge", challenge)
    .is("used_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return { ok: false, reason: "invalid" };
  }
  if (!row) {
    return { ok: false, reason: "pending" };
  }
  if (new Date(row.expires_at as string).getTime() <= Date.now()) {
    return { ok: false, reason: "expired" };
  }
  if (!verifyS256Challenge(verifier, row.code_challenge as string)) {
    return { ok: false, reason: "verifier" };
  }

  const { data: consumed, error: consumeError } = await admin
    .from("desktop_auth_codes")
    .update({
      used_at: nowIso,
      token_ciphertext: "",
    })
    .eq("id", row.id)
    .is("used_at", null)
    .select("id")
    .maybeSingle();

  if (consumeError || !consumed) {
    return { ok: false, reason: "replay" };
  }

  return decryptDesktopTokens(row.token_ciphertext as string);
}

function decryptDesktopTokens(ciphertext: string): ExchangeResult {
  if (!ciphertext) {
    return { ok: false, reason: "invalid" };
  }
  try {
    const parsed = JSON.parse(decryptUtf8(ciphertext, encryptionSecret())) as DesktopSessionTokens;
    if (!parsed.access_token || !parsed.refresh_token) {
      return { ok: false, reason: "invalid" };
    }
    return { ok: true, tokens: parsed };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}
