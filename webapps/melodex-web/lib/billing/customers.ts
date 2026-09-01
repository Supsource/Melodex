import type { User } from "@supabase/supabase-js";

import { createAdminClient } from "@/lib/supabase/admin";

import { getDodoClient } from "./dodo";

export async function getOrCreateDodoCustomer(user: User): Promise<string> {
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("billing_customers")
    .select("dodo_customer_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (existing?.dodo_customer_id) {
    return existing.dodo_customer_id as string;
  }

  const email = user.email?.trim();
  if (!email) {
    throw new Error("Authenticated user is missing an email");
  }

  const name =
    (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name) ||
    (typeof user.user_metadata?.name === "string" && user.user_metadata.name) ||
    email;

  const dodo = getDodoClient();
  const customer = await dodo.customers.create({
    email,
    name,
    metadata: { melodex_user_id: user.id },
  });

  const { error } = await admin.from("billing_customers").upsert({
    user_id: user.id,
    dodo_customer_id: customer.customer_id,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    throw new Error("Failed to persist Dodo customer mapping");
  }

  return customer.customer_id;
}

export async function getMappedDodoCustomerId(userId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("billing_customers")
    .select("dodo_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  return (data?.dodo_customer_id as string | undefined) ?? null;
}
