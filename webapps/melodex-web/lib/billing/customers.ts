import type { User } from "@supabase/supabase-js";

import { createAdminClient } from "@/lib/supabase/admin";

import { getDodoClient, isDodoNotFound } from "./dodo";

function customerName(user: User, email: string): string {
  if (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name) {
    return user.user_metadata.full_name;
  }
  if (typeof user.user_metadata?.name === "string" && user.user_metadata.name) {
    return user.user_metadata.name;
  }
  return email;
}

async function persistDodoCustomer(userId: string, customerId: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from("billing_customers").upsert({
    user_id: userId,
    dodo_customer_id: customerId,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    throw new Error("Failed to persist Dodo customer mapping");
  }
}

async function createDodoCustomer(user: User): Promise<string> {
  const email = user.email?.trim();
  if (!email) {
    throw new Error("Authenticated user is missing an email");
  }
  const dodo = getDodoClient();
  const customer = await dodo.customers.create({
    email,
    name: customerName(user, email),
    metadata: { melodex_user_id: user.id },
  });
  await persistDodoCustomer(user.id, customer.customer_id);
  return customer.customer_id;
}

export async function getOrCreateDodoCustomer(user: User): Promise<string> {
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("billing_customers")
    .select("dodo_customer_id")
    .eq("user_id", user.id)
    .maybeSingle();

  const mappedId = existing?.dodo_customer_id as string | undefined;
  if (mappedId) {
    try {
      await getDodoClient().customers.retrieve(mappedId);
      return mappedId;
    } catch (error) {
      if (!isDodoNotFound(error)) {
        throw error;
      }
    }
  }

  return createDodoCustomer(user);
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
