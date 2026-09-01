import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function generateCodeVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function codeChallengeS256(verifier: string): string {
  return createHash("sha256").update(verifier, "utf8").digest("base64url");
}

export function generateDesktopAuthCode(): string {
  return randomBytes(32).toString("base64url");
}

export function hashDesktopAuthCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function verifyS256Challenge(verifier: string, challenge: string): boolean {
  return constantTimeEqual(codeChallengeS256(verifier), challenge);
}

export function isValidS256Challenge(challenge: string): boolean {
  return /^[A-Za-z0-9_-]{32,128}$/.test(challenge);
}
