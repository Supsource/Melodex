import { cache } from "react";

import { createAdminClient } from "@/lib/supabase/admin";

import type {
  BillingEventFact,
  CustomerFact,
  EntitlementFact,
  EventFact,
  Facts,
  JobFact,
  PresenceFact,
  ProjectFact,
  SubscriptionFact,
  UserFact,
} from "./metrics";

export type AnalyticsLoad = {
  facts: Facts;
  warnings: string[];
  error: string | null;
};

export const loadAnalytics = cache(async (): Promise<AnalyticsLoad> => {
  const warnings: string[] = [];
  try {
    const admin = createAdminClient();
    const users = await listAuthUsers(admin, warnings);
    const projects = await readTable(admin, warnings, "projects", "id, owner_id, name, created_at, updated_at, last_opened_at");
    const jobs = await readTable(
      admin,
      warnings,
      "generation_jobs",
      "id, user_id, project_id, meter, operation_type, status, provider, error_code, prompt_excerpt, started_at, finished_at, created_at"
    );
    const events = await readTable(
      admin,
      warnings,
      "product_events",
      "id, user_id, session_id, project_id, event_name, occurred_at, metadata"
    );
    const presence = await readTable(admin, warnings, "user_presence", "user_id, session_id, last_seen_at, activity");
    const entitlements = await readTable(
      admin,
      warnings,
      "user_entitlements",
      "user_id, plan_id, entitled, status, cancel_at_period_end, current_period_end"
    );
    const subscriptions = await readTable(
      admin,
      warnings,
      "subscriptions",
      "id, user_id, plan_id, dodo_status, is_entitling, cancel_at_next_billing, created_at, current_period_start, current_period_end"
    );
    const billingEvents = await readTable(admin, warnings, "billing_events", "webhook_id, event_type, created_at, payload");
    const customers = await readTable(admin, warnings, "billing_customers", "user_id, dodo_customer_id");

    const facts: Facts = {
      now: new Date(),
      users,
      projects: projects.map(mapProject),
      jobs: jobs.map(mapJob),
      events: events.map(mapEvent),
      presence: presence.map(mapPresence),
      entitlements: entitlements.map(mapEntitlement),
      subscriptions: subscriptions.map(mapSubscription),
      billingEvents: billingEvents.map(mapBilling),
      customers: customers.map(mapCustomer),
    };
    return { facts, warnings, error: null };
  } catch (error) {
    return {
      facts: emptyFacts(),
      warnings,
      error: error instanceof Error ? error.message : "Could not load analytics",
    };
  }
});

function emptyFacts(): Facts {
  return {
    now: new Date(),
    users: [],
    projects: [],
    jobs: [],
    events: [],
    presence: [],
    entitlements: [],
    subscriptions: [],
    billingEvents: [],
    customers: [],
  };
}

type Row = Record<string, unknown>;

async function listAuthUsers(
  admin: ReturnType<typeof createAdminClient>,
  warnings: string[]
): Promise<UserFact[]> {
  const users: UserFact[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      warnings.push(`auth.users: ${error.message}`);
      return [];
    }
    for (const user of data.users) {
      users.push({
        id: user.id,
        email: user.email ?? null,
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at ?? null,
      });
    }
    if (data.users.length < 1000) break;
    if (page === 20) warnings.push("auth.users: truncated at 20,000 users");
  }
  return users;
}

async function readTable(
  admin: ReturnType<typeof createAdminClient>,
  warnings: string[],
  table: string,
  columns: string
): Promise<Row[]> {
  const pageSize = 1000;
  const rows: Row[] = [];
  for (let from = 0; from < 20000; from += pageSize) {
    const { data, error } = await admin.from(table).select(columns).range(from, from + pageSize - 1);
    if (error) {
      warnings.push(`${table}: ${error.message}`);
      return [];
    }
    const batch = (data ?? []) as unknown as Row[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
    if (from + pageSize >= 20000) warnings.push(`${table}: truncated at 20,000 rows`);
  }
  return rows;
}

function text(row: Row, key: string): string | null {
  const value = row[key];
  return typeof value === "string" ? value : null;
}

function bool(row: Row, key: string): boolean {
  return row[key] === true;
}

function mapProject(row: Row): ProjectFact {
  return {
    id: text(row, "id") ?? "",
    userId: text(row, "owner_id") ?? "",
    name: text(row, "name") ?? "Untitled",
    createdAt: text(row, "created_at") ?? "",
    updatedAt: text(row, "updated_at") ?? "",
    lastOpenedAt: text(row, "last_opened_at"),
  };
}

function mapJob(row: Row): JobFact {
  return {
    id: text(row, "id") ?? "",
    userId: text(row, "user_id") ?? "",
    projectId: text(row, "project_id"),
    meter: text(row, "meter") ?? "",
    operationType: text(row, "operation_type") ?? "",
    status: text(row, "status") ?? "",
    provider: text(row, "provider") ?? "",
    errorCode: text(row, "error_code"),
    promptExcerpt: text(row, "prompt_excerpt"),
    startedAt: text(row, "started_at"),
    finishedAt: text(row, "finished_at"),
    createdAt: text(row, "created_at") ?? "",
  };
}

function mapEvent(row: Row): EventFact {
  const metadata = row.metadata;
  return {
    id: text(row, "id") ?? "",
    userId: text(row, "user_id"),
    sessionId: text(row, "session_id"),
    projectId: text(row, "project_id"),
    eventName: text(row, "event_name") ?? "",
    occurredAt: text(row, "occurred_at") ?? "",
    metadata: metadata && typeof metadata === "object" && !Array.isArray(metadata) ? (metadata as Record<string, unknown>) : {},
  };
}

function mapPresence(row: Row): PresenceFact {
  return {
    userId: text(row, "user_id") ?? "",
    sessionId: text(row, "session_id"),
    lastSeenAt: text(row, "last_seen_at") ?? "",
    activity: text(row, "activity") ?? "idle",
  };
}

function mapEntitlement(row: Row): EntitlementFact {
  return {
    userId: text(row, "user_id") ?? "",
    planId: text(row, "plan_id") ?? "free",
    entitled: bool(row, "entitled"),
    status: text(row, "status") ?? "",
    cancelAtPeriodEnd: bool(row, "cancel_at_period_end"),
    currentPeriodEnd: text(row, "current_period_end"),
  };
}

function mapSubscription(row: Row): SubscriptionFact {
  return {
    id: text(row, "id") ?? "",
    userId: text(row, "user_id") ?? "",
    planId: text(row, "plan_id") ?? "free",
    status: text(row, "dodo_status") ?? "",
    isEntitling: bool(row, "is_entitling"),
    cancelAtNextBilling: bool(row, "cancel_at_next_billing"),
    createdAt: text(row, "created_at") ?? "",
    currentPeriodStart: text(row, "current_period_start"),
    currentPeriodEnd: text(row, "current_period_end"),
  };
}

function mapBilling(row: Row): BillingEventFact {
  return {
    id: text(row, "webhook_id") ?? "",
    eventType: text(row, "event_type") ?? "",
    createdAt: text(row, "created_at") ?? "",
    payload: row.payload ?? {},
  };
}

function mapCustomer(row: Row): CustomerFact {
  return {
    userId: text(row, "user_id") ?? "",
    dodoCustomerId: text(row, "dodo_customer_id") ?? "",
  };
}

export function tableBlocked(warnings: string[], table: string): boolean {
  return warnings.some((warning) => warning.startsWith(`${table}:`));
}
