import DodoPayments from "dodopayments";

let cached: DodoPayments | null = null;

function dodoEnvironment(): "live_mode" | "test_mode" {
  const raw = process.env.DODO_PAYMENTS_ENVIRONMENT?.trim();
  if (raw === "live_mode" || raw === "live") {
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
