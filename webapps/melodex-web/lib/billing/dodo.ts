import DodoPayments from "dodopayments";

let cached: DodoPayments | null = null;

const LIVE_ALIASES = new Set(["live_mode", "live", "production"]);

const PRODUCT_ENV_MISMATCH =
  "This plan is not available in the current Dodo environment. Live product IDs need DODO_PAYMENTS_ENVIRONMENT=live_mode and the live API key.";

export function dodoEnvironment(
  raw: string | undefined = process.env.DODO_PAYMENTS_ENVIRONMENT
): "live_mode" | "test_mode" {
  const normalized = raw?.trim().toLowerCase() ?? "";
  if (LIVE_ALIASES.has(normalized)) {
    return "live_mode";
  }
  return "test_mode";
}

export function getDodoClient(): DodoPayments {
  if (cached) {
    return cached;
  }
  const bearerToken = process.env.DODO_PAYMENTS_API_KEY?.trim();
  if (!bearerToken) {
    throw new Error("Missing DODO_PAYMENTS_API_KEY");
  }
  cached = new DodoPayments({
    bearerToken,
    webhookKey: process.env.DODO_PAYMENTS_WEBHOOK_KEY?.trim() ?? null,
    environment: dodoEnvironment(),
  });
  return cached;
}

export function dodoHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" ? status : undefined;
}

export function isDodoNotFound(error: unknown): boolean {
  if (dodoHttpStatus(error) === 404) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /\b404\b/.test(message) || /not found/i.test(message);
}

export function dodoCheckoutFailure(error: unknown): { status: number; error: string } {
  const status = dodoHttpStatus(error);
  const message = error instanceof Error ? error.message : String(error ?? "");
  const productMissing =
    status === 422 ||
    /product .+ does not exist/i.test(message) ||
    (/does not exist/i.test(message) && /product/i.test(message));
  if (productMissing) {
    return { status: 422, error: PRODUCT_ENV_MISMATCH };
  }
  if (status !== undefined && status >= 500) {
    return { status: 502, error: "Checkout unavailable" };
  }
  if (status === 404 || status === 401 || status === 403) {
    return { status: 502, error: "Checkout unavailable" };
  }
  return { status: 500, error: "Checkout failed" };
}
