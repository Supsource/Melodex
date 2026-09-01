import { NextResponse } from "next/server";

import { applyVerifiedDodoEvent } from "@/lib/billing/apply-webhook";
import { getDodoClient } from "@/lib/billing/dodo";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const dodo = getDodoClient();

  let event;
  try {
    event = dodo.webhooks.unwrap(rawBody, {
      headers: {
        "webhook-id": request.headers.get("webhook-id") ?? "",
        "webhook-signature": request.headers.get("webhook-signature") ?? "",
        "webhook-timestamp": request.headers.get("webhook-timestamp") ?? "",
      },
    });
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const webhookId = request.headers.get("webhook-id")?.trim();
  if (!webhookId) {
    return NextResponse.json({ error: "Missing webhook-id" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("billing_events")
    .select("webhook_id")
    .eq("webhook_id", webhookId)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  const result = await applyVerifiedDodoEvent(event);
  if (!result.applied && result.reason === "unmapped") {
    return NextResponse.json({ error: "Unmapped subscription" }, { status: 500 });
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    payload = { type: event.type };
  }

  const { error: insertError } = await admin.from("billing_events").insert({
    webhook_id: webhookId,
    event_type: event.type,
    payload,
  });

  if (insertError?.code === "23505") {
    return NextResponse.json({ received: true, duplicate: true });
  }
  if (insertError) {
    return NextResponse.json({ error: "Failed to persist event" }, { status: 500 });
  }

  return NextResponse.json({ received: true, applied: result.applied });
}
