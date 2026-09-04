/**
 * Shared Supabase query helpers for the admin panel.
 *
 * These run in Server Components — they use the server-side Supabase client
 * and return plain objects safe to pass to Client Components.
 */

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AdminUser, ActivityEvent, ServiceHealth, PlatformMetrics } from "./types";
import { SERVICES } from "./types";

async function entitlementPlansByUserId(userIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (userIds.length === 0) {
    return map;
  }
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("user_entitlements")
      .select("user_id, plan_id")
      .in("user_id", userIds);
    for (const row of data ?? []) {
      map.set(row.user_id as string, row.plan_id as string);
    }
  } catch {
    /* service role not configured */
  }
  return map;
}

// ── Platform Metrics ──

export async function getPlatformMetrics(): Promise<PlatformMetrics> {
  const supabase = await createClient();

  // Total users
  const { count: totalUsers } = await supabase
    .from("users_view" as never)
    .select("*", { count: "exact", head: true });

  // Fallback: if no users_view table exists, we'll return 0s
  // In a real setup, this would query a Supabase RPC or view
  const metrics: PlatformMetrics = {
    total_users: totalUsers ?? 0,
    active_users_7d: 0,
    active_users_30d: 0,
    new_users_week: 0,
    new_users_month: 0,
    plan_distribution: {},
    signups_by_day: [],
  };

  return metrics;
}

/**
 * Fetch user list from Supabase auth admin API.
 * Falls back to auth.users metadata when available.
 */
export async function getUsers(options: {
  page?: number;
  pageSize?: number;
  search?: string;
  plan?: string;
}): Promise<{ users: AdminUser[]; total: number }> {
  const { page = 1, pageSize = 25, search, plan } = options;
  const supabase = await createClient();

  // Use Supabase auth admin listUsers if service_role key is available
  // Otherwise, query from a users_view or metadata table
  let query = supabase
    .from("auth.users" as never)
    .select(
      `
      id,
      email,
      raw_user_meta_data,
      created_at,
      last_sign_in_at
    `,
      { count: "exact" }
    );

  if (search) {
    query = query.or(
      `email.ilike.%${search}%,raw_user_meta_data->>full_name.ilike.%${search}%`
    );
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error || !data) {
    return { users: [], total: 0 };
  }

  const users: AdminUser[] = data.map((row: Record<string, unknown>) => {
    const meta = (row.raw_user_meta_data ?? {}) as Record<string, string>;
    return {
      id: row.id as string,
      email: row.email as string | null,
      full_name: meta.full_name ?? meta.name ?? null,
      avatar_url: meta.avatar_url ?? meta.picture ?? null,
      plan: "free",
      auth_provider: "email",
      created_at: row.created_at as string,
      last_sign_in_at: (row.last_sign_in_at as string) ?? null,
    };
  });

  const plans = await entitlementPlansByUserId(users.map((user) => user.id));
  for (const user of users) {
    user.plan = plans.get(user.id) ?? "free";
  }

  const filtered =
    plan && plan !== "all" ? users.filter((user) => user.plan === plan) : users;

  return { users: filtered, total: count ?? 0 };
}

/**
 * Fetch a single user by ID.
 */
export async function getUserById(
  id: string
): Promise<AdminUser | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("auth.users" as never)
    .select(
      `
      id,
      email,
      raw_user_meta_data,
      created_at,
      last_sign_in_at
    `
    )
    .eq("id", id)
    .single();

  if (error || !data) return null;

  const meta = ((data as Record<string, unknown>).raw_user_meta_data ?? {}) as Record<string, string>;
  const row = data as Record<string, unknown>;
  const plans = await entitlementPlansByUserId([row.id as string]);

  return {
    id: row.id as string,
    email: row.email as string | null,
    full_name: meta.full_name ?? meta.name ?? null,
    avatar_url: meta.avatar_url ?? meta.picture ?? null,
    plan: plans.get(row.id as string) ?? "free",
    auth_provider: "email",
    created_at: row.created_at as string,
    last_sign_in_at: (row.last_sign_in_at as string) ?? null,
  };
}

/**
 * Fetch activity log entries.
 */
export async function getActivityLog(options: {
  page?: number;
  pageSize?: number;
  eventType?: string;
  userId?: string;
}): Promise<{ events: ActivityEvent[]; total: number }> {
  const { page = 1, pageSize = 50, eventType, userId } = options;
  const supabase = await createClient();

  // Query activity_log without complex joins to avoid Supabase type inference issues
  let query = supabase
    .from("activity_log")
    .select("*", { count: "exact" });

  if (eventType && eventType !== "all") {
    query = query.eq("event_type", eventType);
  }

  if (userId) {
    query = query.eq("user_id", userId);
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error || !data) return { events: [], total: 0 };

  // Fetch user details in a second query for non-null user_ids
  const userIds = [
    ...new Set(
      data
        .map((row) => row.user_id as string | null)
        .filter((id): id is string => id !== null)
    ),
  ];

  const userMap = new Map<string, { email: string | null; full_name: string | null }>();

  if (userIds.length > 0) {
    const { data: usersData } = await supabase
      .from("auth.users" as never)
      .select("id, email, raw_user_meta_data")
      .in("id", userIds);

    if (usersData) {
      for (const u of usersData) {
        const row = u as Record<string, unknown>;
        const meta = (row.raw_user_meta_data ?? {}) as Record<string, string>;
        userMap.set(row.id as string, {
          email: row.email as string | null,
          full_name: meta.full_name ?? meta.name ?? null,
        });
      }
    }
  }

  const events: ActivityEvent[] = data.map((row) => ({
    id: row.id as string,
    user_id: row.user_id as string | null,
    event_type: row.event_type as string,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
    created_at: row.created_at as string,
    user: row.user_id ? (userMap.get(row.user_id as string) ?? null) : null,
  }));

  return { events, total: count ?? 0 };
}

/**
 * Fetch service health statuses.
 */
export async function getServiceHealth(): Promise<ServiceHealth[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("service_health")
    .select("*")
    .order("service_name");

  if (error || !data) {
    // Return unknown status for all services if table doesn't exist yet
    return SERVICES.map((s) => ({
      service_name: s.key,
      status: "unknown" as const,
      latency_ms: null,
      last_checked: new Date().toISOString(),
      metadata: {},
    }));
  }

  return data.map((row: Record<string, unknown>) => ({
    service_name: row.service_name as string,
    status: row.status as ServiceHealth["status"],
    latency_ms: row.latency_ms as number | null,
    last_checked: row.last_checked as string,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
  }));
}
