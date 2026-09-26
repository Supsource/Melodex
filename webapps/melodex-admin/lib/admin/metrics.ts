export type UserFact = {
  id: string;
  email: string | null;
  createdAt: string;
  lastSignInAt: string | null;
};

export type ProjectFact = {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
};

export type JobFact = {
  id: string;
  userId: string;
  projectId: string | null;
  meter: string;
  operationType: string;
  status: string;
  provider: string;
  errorCode: string | null;
  promptExcerpt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
};

export type EventFact = {
  id: string;
  userId: string | null;
  sessionId: string | null;
  projectId: string | null;
  eventName: string;
  occurredAt: string;
  metadata: Record<string, unknown>;
};

export type PresenceFact = {
  userId: string;
  sessionId: string | null;
  lastSeenAt: string;
  activity: string;
};

export type EntitlementFact = {
  userId: string;
  planId: string;
  entitled: boolean;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
};

export type SubscriptionFact = {
  id: string;
  userId: string;
  planId: string;
  status: string;
  isEntitling: boolean;
  cancelAtNextBilling: boolean;
  createdAt: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
};

export type BillingEventFact = {
  id: string;
  eventType: string;
  createdAt: string;
  payload: unknown;
};

export type CustomerFact = {
  userId: string;
  dodoCustomerId: string;
};

export type Facts = {
  now: Date;
  users: UserFact[];
  projects: ProjectFact[];
  jobs: JobFact[];
  events: EventFact[];
  presence: PresenceFact[];
  entitlements: EntitlementFact[];
  subscriptions: SubscriptionFact[];
  billingEvents: BillingEventFact[];
  customers: CustomerFact[];
};

export const ACTIVE_WINDOW_MS = 2 * 60 * 1000;

export const CATALOG_MONTHLY_CENTS: Record<string, number> = {
  hobby: 2000,
  creator: 4500,
  producer: 10000,
  label: 10000,
};

const CASH_EVENT_TYPES = new Set([
  "subscription.active",
  "subscription.renewed",
  "payment.succeeded",
]);

const AMOUNT_KEYS = new Set([
  "amount",
  "total_amount",
  "settlement_amount",
  "recurring_pre_tax_amount",
  "payment_amount",
]);

const TERMINAL = new Set(["completed", "failed"]);
const IN_FLIGHT = new Set(["pending", "reserved", "running"]);

export type WindowMetric = {
  current: number;
  previous: number;
  delta: string;
};

export type CashResult =
  | { available: true; cents: number }
  | { available: false; reason: string };

export type FunnelStep = {
  id: string;
  label: string;
  count: number;
  fromPrevious: number | null;
  lost: number | null;
  note?: string;
};

export type ErrorGroup = {
  key: string;
  source: string;
  title: string;
  message: string;
  users: number;
  occurrences: number;
  sessions: number;
  firstSeen: string;
  lastSeen: string;
};

export type UserStat = {
  id: string;
  email: string | null;
  createdAt: string;
  lastActive: string | null;
  sessions: number;
  projects: number;
  songs: number;
  aiActions: number;
  lastAi: string | null;
  exports: number;
  plan: string;
  paying: boolean;
  amountPaidCents: number | null;
  returning: boolean;
  activeNow: boolean;
};

export type TimelineItem = {
  id: string;
  at: string;
  kind: string;
  title: string;
  detail: string | null;
  projectId: string | null;
  action: string | null;
  provider: string | null;
  latencyMs: number | null;
  success: boolean | null;
  error: string | null;
};

export type Report = {
  generatedAt: string;
  totals: {
    users: number;
    newUsers: { day: WindowMetric; week: WindowMetric; month: WindowMetric };
    activeNow: number;
    dau: WindowMetric;
    wau: WindowMetric;
    mau: WindowMetric;
    returning: number;
    activation: { users: number; rate: number | null };
    songs: { day: WindowMetric; week: WindowMetric; month: WindowMetric; allTime: number };
    aiActions: { day: WindowMetric; week: WindowMetric; month: WindowMetric; allTime: number };
    payingUsers: number;
    catalogMrrCents: number;
    cashAllTime: CashResult;
    cashToday: CashResult;
    cashMonth: CashResult;
  };
  topUsers: UserStat[];
  funnel: FunnelStep[];
  retention: {
    d1: Rate | null;
    d7: Rate | null;
    d30: Rate | null;
    cohorts: CohortRow[];
  };
  usage: {
    projects: number;
    projectsEdited: number;
    exports: number;
    stemExports: number;
    sessions: number;
    averageSessionMs: number | null;
    songsPerActiveUser: number | null;
    aiPerActiveUser: number | null;
    songSeries: { date: string; count: number }[];
    aiSeries: { date: string; count: number }[];
  };
  ai: {
    successful: number;
    failed: number;
    averageLatencyMs: number | null;
    byAction: { action: string; count: number }[];
    byProvider: { provider: string; count: number }[];
    topUsers: UserStat[];
    costAvailable: false;
  };
  revenue: {
    catalogMrrCents: number;
    cashAllTime: CashResult;
    cashToday: CashResult;
    cashMonth: CashResult;
    payingUsers: number;
    newPayingUsers: WindowMetric;
    cancellations: number;
    scheduledCancellations: number;
    refunds: { count: number; cents: number | null };
    byPlan: { plan: string; users: number; catalogCents: number }[];
    series: { date: string; cents: number | null }[];
    payers: UserStat[];
  };
  errors: ErrorGroup[];
  inFlightJobs: number;
  recent: TimelineItem[];
  users: UserStat[];
};

export type Rate = { retained: number; eligible: number; rate: number };
export type CohortRow = {
  week: string;
  size: number;
  weeks: Array<number | null>;
};

export function deltaLabel(current: number, previous: number): string {
  if (previous === 0 && current === 0) return "—";
  if (previous === 0) return "new";
  const pct = Math.round(((current - previous) / previous) * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

export function extractChargeCents(payload: unknown): number | null {
  const currency = findString(payload, "currency");
  if (currency && currency.toUpperCase() !== "USD") return null;
  const amount = findAmount(payload);
  if (amount == null || !Number.isFinite(amount)) return null;
  if (!Number.isInteger(amount)) return Math.round(amount * 100);
  return amount;
}

export function buildReport(facts: Facts): Report {
  const now = facts.now.getTime();
  const activity = activityByUser(facts);
  const songs = songTimes(facts);
  const ai = aiTimes(facts);
  const entitlements = new Map(facts.entitlements.map((row) => [row.userId, row]));
  const presence = new Map(facts.presence.map((row) => [row.userId, row]));
  const customers = new Map(facts.customers.map((row) => [row.dodoCustomerId, row.userId]));
  const billingByUser = groupBilling(facts.billingEvents, customers);

  const users = facts.users.map((user) =>
    userStat(user, facts, activity, entitlements, presence, billingByUser, now)
  );
  const byId = new Map(users.map((user) => [user.id, user]));

  const day = windowPair(now, 1);
  const week = windowPair(now, 7);
  const month = windowPair(now, 30);

  const activeUserIds = new Set<string>();
  for (const [userId, times] of activity) {
    if (times.some((time) => time >= now - 30 * 86_400_000 && time < now)) {
      activeUserIds.add(userId);
    }
  }

  const songAll = songs.length;
  const aiAll = ai.length;
  const mauCurrent = distinctIn(activity, month.current);
  const activationUsers = users.filter((user) => user.projects > 0 && user.songs > 0).length;

  return {
    generatedAt: facts.now.toISOString(),
    totals: {
      users: facts.users.length,
      newUsers: {
        day: countWindow(facts.users.map((user) => Date.parse(user.createdAt)), day),
        week: countWindow(facts.users.map((user) => Date.parse(user.createdAt)), week),
        month: countWindow(facts.users.map((user) => Date.parse(user.createdAt)), month),
      },
      activeNow: facts.presence.filter((row) => now - Date.parse(row.lastSeenAt) < ACTIVE_WINDOW_MS && now >= Date.parse(row.lastSeenAt)).length,
      dau: distinctWindow(activity, day),
      wau: distinctWindow(activity, week),
      mau: distinctWindow(activity, month),
      returning: users.filter((user) => user.returning).length,
      activation: {
        users: activationUsers,
        rate: facts.users.length === 0 ? null : activationUsers / facts.users.length,
      },
      songs: {
        day: countWindow(songs.map((row) => row.at), day),
        week: countWindow(songs.map((row) => row.at), week),
        month: countWindow(songs.map((row) => row.at), month),
        allTime: songAll,
      },
      aiActions: {
        day: countWindow(ai.map((row) => row.at), day),
        week: countWindow(ai.map((row) => row.at), week),
        month: countWindow(ai.map((row) => row.at), month),
        allTime: aiAll,
      },
      payingUsers: users.filter((user) => user.paying).length,
      catalogMrrCents: catalogMrr(facts.entitlements),
      cashAllTime: cashCollected(facts.billingEvents, 0, now + 1),
      cashToday: cashCollected(facts.billingEvents, day.current.start, day.current.end),
      cashMonth: cashCollected(facts.billingEvents, month.current.start, month.current.end),
    },
    topUsers: windowedUsers(users, songs, ai, facts.events, week.current),
    funnel: funnel(facts, activity),
    retention: retention(facts, activity),
    usage: usage(facts, songs, ai, mauCurrent),
    ai: aiBreakdown(ai, users),
    revenue: revenue(facts, users, month),
    errors: errorGroups(facts, customers),
    inFlightJobs: facts.jobs.filter((job) => IN_FLIGHT.has(job.status)).length,
    recent: recentTimeline(facts, byId).slice(0, 12),
    users,
  };
}

export function timelineFor(facts: Facts, userId: string): TimelineItem[] {
  const reportUsers = new Map(facts.users.map((user) => [user.id, user]));
  const user = reportUsers.get(userId);
  const items: TimelineItem[] = [];
  if (user) {
    items.push({
      id: `signup-${user.id}`,
      at: user.createdAt,
      kind: "signup",
      title: "Signed up",
      detail: null,
      projectId: null,
      action: null,
      provider: null,
      latencyMs: null,
      success: null,
      error: null,
    });
  }
  for (const project of facts.projects) {
    if (project.userId !== userId) continue;
    items.push(item(`project-${project.id}`, project.createdAt, "project", "Project created", project.name, project.id));
  }
  for (const job of facts.jobs) {
    if (job.userId !== userId) continue;
    items.push(jobItem(job));
  }
  for (const event of facts.events) {
    if (event.userId !== userId) continue;
    if (event.metadata.source === "generation_job") continue;
    items.push(eventItem(event));
  }
  const customers = new Map(facts.customers.map((row) => [row.dodoCustomerId, row.userId]));
  for (const event of facts.billingEvents) {
    if (billingUserId(event.payload, customers) !== userId) continue;
    const cents = extractChargeCents(event.payload);
    items.push({
      id: `bill-${event.id}`,
      at: event.createdAt,
      kind: "payment",
      title: event.eventType,
      detail: cents == null ? "No charge amount in this Dodo event" : formatCents(cents),
      projectId: null,
      action: null,
      provider: "dodo",
      latencyMs: null,
      success: !event.eventType.includes("failed"),
      error: event.eventType.includes("failed") ? event.eventType : null,
    });
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

function item(
  id: string,
  at: string,
  kind: string,
  title: string,
  detail: string | null,
  projectId: string | null
): TimelineItem {
  return {
    id,
    at,
    kind,
    title,
    detail,
    projectId,
    action: null,
    provider: null,
    latencyMs: null,
    success: null,
    error: null,
  };
}

function jobItem(job: JobFact): TimelineItem {
  const success = job.status === "completed";
  return {
    id: `job-${job.id}`,
    at: job.finishedAt ?? job.createdAt,
    kind: "ai",
    title: actionLabel(job.operationType || job.meter || "generation"),
    detail: job.promptExcerpt,
    projectId: job.projectId,
    action: job.operationType || job.meter,
    provider: job.provider || null,
    latencyMs: latency(job.startedAt, job.finishedAt),
    success: TERMINAL.has(job.status) ? success : null,
    error: job.status === "failed" ? job.errorCode || "failed" : null,
  };
}

function eventItem(event: EventFact): TimelineItem {
  const meta = event.metadata;
  const failed = event.eventName === "ai_action_failed" || event.eventName === "error_occurred";
  return {
    id: `event-${event.id}`,
    at: event.occurredAt,
    kind: event.eventName.startsWith("ai_") ? "ai" : event.eventName,
    title: eventTitle(event),
    detail: stringMeta(meta, "promptExcerpt") || stringMeta(meta, "message"),
    projectId: event.projectId,
    action: stringMeta(meta, "action"),
    provider: stringMeta(meta, "model") || stringMeta(meta, "source"),
    latencyMs: numberMeta(meta, "latencyMs"),
    success: event.eventName.startsWith("ai_") ? !failed : null,
    error: stringMeta(meta, "error") || (failed ? stringMeta(meta, "message") : null),
  };
}

function eventTitle(event: EventFact): string {
  switch (event.eventName) {
    case "app_opened":
      return "Opened Melodex";
    case "session_started":
      return "Session started";
    case "session_ended":
      return "Session ended";
    case "project_exported":
      return `Exported ${stringMeta(event.metadata, "format") || "project"}`;
    case "error_occurred":
      return "Client error";
    case "ai_action_completed":
    case "ai_action_failed":
      return actionLabel(stringMeta(event.metadata, "action") || stringMeta(event.metadata, "source") || "ai");
    default:
      return event.eventName;
  }
}

export function actionLabel(action: string): string {
  switch (action) {
    case "song_generation":
    case "song":
    case "generation":
    case "lyria":
      return "Generate song";
    case "midi_generation":
    case "midi":
      return "Generate instrument";
    case "content_generation":
      return "Generate content";
    case "project_edit":
    case "edit":
      return "AI edit";
    case "chat":
      return "AI chat";
    case "transcribe":
      return "Transcribe";
    default:
      return action.replaceAll("_", " ");
  }
}

type Span = { start: number; end: number };
type Pair = { current: Span; previous: Span };

function windowPair(now: number, days: number): Pair {
  const width = days * 86_400_000;
  return {
    current: { start: now - width, end: now },
    previous: { start: now - width * 2, end: now - width },
  };
}

function inSpan(time: number, span: Span): boolean {
  return time >= span.start && time < span.end;
}

function countWindow(times: number[], pair: Pair): WindowMetric {
  const current = times.filter((time) => inSpan(time, pair.current)).length;
  const previous = times.filter((time) => inSpan(time, pair.previous)).length;
  return { current, previous, delta: deltaLabel(current, previous) };
}

function distinctIn(activity: Map<string, number[]>, span: Span): number {
  let count = 0;
  for (const times of activity.values()) {
    if (times.some((time) => inSpan(time, span))) count += 1;
  }
  return count;
}

function distinctWindow(activity: Map<string, number[]>, pair: Pair): WindowMetric {
  const current = distinctIn(activity, pair.current);
  const previous = distinctIn(activity, pair.previous);
  return { current, previous, delta: deltaLabel(current, previous) };
}

function activityByUser(facts: Facts): Map<string, number[]> {
  const map = new Map<string, number[]>();
  const add = (userId: string | null, iso: string | null) => {
    if (!userId || !iso) return;
    const time = Date.parse(iso);
    if (Number.isNaN(time)) return;
    const list = map.get(userId) ?? [];
    list.push(time);
    map.set(userId, list);
  };
  for (const job of facts.jobs) add(job.userId, job.createdAt);
  for (const project of facts.projects) {
    add(project.userId, project.createdAt);
    add(project.userId, project.updatedAt);
    add(project.userId, project.lastOpenedAt);
  }
  for (const event of facts.events) {
    if (event.metadata.source === "generation_job") continue;
    add(event.userId, event.occurredAt);
  }
  return map;
}

function isSongJob(job: JobFact): boolean {
  return job.status === "completed" && (job.meter === "song" || job.meter === "generation" || job.operationType === "song_generation");
}

function isEditJob(job: JobFact): boolean {
  return job.status === "completed" && (job.meter === "edit" || job.operationType === "project_edit");
}

function countsAsAiEvent(event: EventFact): boolean {
  if (event.metadata.source === "generation_job") return false;
  return event.eventName === "ai_action_completed" || event.eventName === "ai_action_failed";
}

function isLyriaSong(event: EventFact): boolean {
  return event.eventName === "ai_action_completed" && event.metadata.source === "lyria";
}

function songTimes(facts: Facts): { userId: string; at: number }[] {
  const rows: { userId: string; at: number }[] = [];
  for (const job of facts.jobs) {
    if (!isSongJob(job)) continue;
    rows.push({ userId: job.userId, at: Date.parse(job.finishedAt ?? job.createdAt) });
  }
  for (const event of facts.events) {
    if (!isLyriaSong(event) || !event.userId) continue;
    rows.push({ userId: event.userId, at: Date.parse(event.occurredAt) });
  }
  return rows;
}

function aiTimes(facts: Facts): { userId: string; at: number; success: boolean; action: string; provider: string; latencyMs: number | null }[] {
  const rows: { userId: string; at: number; success: boolean; action: string; provider: string; latencyMs: number | null }[] = [];
  for (const job of facts.jobs) {
    if (!TERMINAL.has(job.status)) continue;
    rows.push({
      userId: job.userId,
      at: Date.parse(job.finishedAt ?? job.createdAt),
      success: job.status === "completed",
      action: job.operationType || job.meter || "generation",
      provider: job.provider || "unknown",
      latencyMs: latency(job.startedAt, job.finishedAt),
    });
  }
  for (const event of facts.events) {
    if (!countsAsAiEvent(event) || !event.userId) continue;
    rows.push({
      userId: event.userId,
      at: Date.parse(event.occurredAt),
      success: event.eventName === "ai_action_completed",
      action: stringMeta(event.metadata, "action") || stringMeta(event.metadata, "source") || "ai",
      provider: stringMeta(event.metadata, "model") || stringMeta(event.metadata, "source") || "unknown",
      latencyMs: numberMeta(event.metadata, "latencyMs"),
    });
  }
  return rows;
}

function userStat(
  user: UserFact,
  facts: Facts,
  activity: Map<string, number[]>,
  entitlements: Map<string, EntitlementFact>,
  presence: Map<string, PresenceFact>,
  billingByUser: Map<string, BillingEventFact[]>,
  now: number
): UserStat {
  const projects = facts.projects.filter((project) => project.userId === user.id);
  const songs = songTimes(facts).filter((row) => row.userId === user.id).length;
  const aiActions = aiTimes(facts).filter((row) => row.userId === user.id);
  const sessions = facts.events.filter((event) => event.userId === user.id && event.eventName === "session_started").length;
  const exports = facts.events.filter((event) => event.userId === user.id && event.eventName === "project_exported").length;
  const entitlement = entitlements.get(user.id);
  const plan = entitlement?.planId || "free";
  const paying = Boolean(entitlement?.entitled && CATALOG_MONTHLY_CENTS[plan]);
  const seen = presence.get(user.id);
  const activeNow = Boolean(seen && now - Date.parse(seen.lastSeenAt) < ACTIVE_WINDOW_MS && now >= Date.parse(seen.lastSeenAt));
  const days = new Set((activity.get(user.id) ?? []).map((time) => new Date(time).toISOString().slice(0, 10)));
  const lastAi = aiActions.reduce<number | null>((latest, row) => (latest == null || row.at > latest ? row.at : latest), null);
  const lastActive = latestTime([
    user.lastSignInAt,
    seen?.lastSeenAt ?? null,
    ...projects.flatMap((project) => [project.updatedAt, project.lastOpenedAt]),
    ...facts.jobs.filter((job) => job.userId === user.id).map((job) => job.finishedAt ?? job.createdAt),
    ...facts.events.filter((event) => event.userId === user.id).map((event) => event.occurredAt),
  ]);
  return {
    id: user.id,
    email: user.email,
    createdAt: user.createdAt,
    lastActive,
    sessions,
    projects: projects.length,
    songs,
    aiActions: aiActions.length,
    lastAi: lastAi == null ? null : new Date(lastAi).toISOString(),
    exports,
    plan,
    paying,
    amountPaidCents: userCash(billingByUser.get(user.id) ?? []),
    returning: days.size >= 2,
    activeNow,
  };
}

function userCash(events: BillingEventFact[]): number | null {
  const charges = events.filter((event) => CASH_EVENT_TYPES.has(event.eventType));
  if (charges.length === 0) return 0;
  let cents = 0;
  for (const event of charges) {
    const amount = extractChargeCents(event.payload);
    if (amount == null) return null;
    cents += amount;
  }
  return cents;
}

function funnel(facts: Facts, activity: Map<string, number[]>): FunnelStep[] {
  const signed = new Set(facts.users.map((user) => user.id));
  const opened = new Set<string>();
  for (const userId of signed) {
    if ((activity.get(userId) ?? []).length > 0) opened.add(userId);
  }
  const projectUsers = new Set(facts.projects.map((project) => project.userId));
  const songUsers = new Set(songTimes(facts).map((row) => row.userId));
  const editUsers = new Set<string>();
  for (const job of facts.jobs) {
    if (isEditJob(job)) editUsers.add(job.userId);
  }
  const songCounts = new Map<string, number>();
  for (const row of songTimes(facts)) songCounts.set(row.userId, (songCounts.get(row.userId) ?? 0) + 1);
  const multi = new Set([...songCounts].filter(([, count]) => count >= 2).map(([userId]) => userId));
  const exported = new Set(
    facts.events.filter((event) => event.eventName === "project_exported" && event.userId).map((event) => event.userId as string)
  );
  const returned = new Set<string>();
  for (const user of facts.users) {
    const signup = user.createdAt.slice(0, 10);
    const days = new Set((activity.get(user.id) ?? []).map((time) => new Date(time).toISOString().slice(0, 10)));
    days.delete(signup);
    if (days.size > 0) returned.add(user.id);
  }
  const paid = new Set(
    facts.entitlements.filter((row) => row.entitled && CATALOG_MONTHLY_CENTS[row.planId]).map((row) => row.userId)
  );

  const created = intersect(opened, projectUsers);
  const firstSong = intersect(created, songUsers);
  const firstEdit = intersect(firstSong, editUsers);
  const multiple = intersect(firstEdit, multi);
  const exportStep = intersect(multiple, exported);
  const returnedStep = intersect(multiple, returned);
  const paidStep = intersect(returnedStep, paid);

  return [
    step("signed_up", "Signed up", signed),
    step("opened", "Opened Melodex", opened, signed),
    step("project", "Created first project", created, opened),
    step("song", "Generated first song", firstSong, created),
    step("edit", "Made first AI edit", firstEdit, firstSong),
    step("multiple", "Generated multiple songs", multiple, firstEdit),
    step("export", "Exported a song", exportStep, multiple, "Exports are counted only after the desktop client started sending them."),
    step("returned", "Returned later", returnedStep, multiple, "Return is measured from the multiple-song step, because export tracking is newer than the rest of the product."),
    step("paid", "Paid", paidStep, returnedStep),
  ];
}

function step(id: string, label: string, current: Set<string>, previous?: Set<string>, note?: string): FunnelStep {
  if (!previous) {
    return { id, label, count: current.size, fromPrevious: null, lost: null, note };
  }
  const continued = intersect(previous, current).size;
  return {
    id,
    label,
    count: current.size,
    fromPrevious: previous.size === 0 ? null : continued / previous.size,
    lost: previous.size - continued,
    note,
  };
}

function intersect(left: Set<string>, right: Set<string>): Set<string> {
  const out = new Set<string>();
  for (const id of left) {
    if (right.has(id)) out.add(id);
  }
  return out;
}

function retention(facts: Facts, activity: Map<string, number[]>): Report["retention"] {
  return {
    d1: dayRetention(facts, activity, 1),
    d7: dayRetention(facts, activity, 7),
    d30: dayRetention(facts, activity, 30),
    cohorts: cohorts(facts, activity),
  };
}

function dayRetention(facts: Facts, activity: Map<string, number[]>, day: number): Rate | null {
  const nowDay = facts.now.toISOString().slice(0, 10);
  let eligible = 0;
  let retained = 0;
  for (const user of facts.users) {
    const signup = user.createdAt.slice(0, 10);
    const target = shiftDay(signup, day);
    if (target >= nowDay) continue;
    eligible += 1;
    const days = new Set((activity.get(user.id) ?? []).map((time) => new Date(time).toISOString().slice(0, 10)));
    if (days.has(target)) retained += 1;
  }
  if (eligible === 0) return null;
  return { retained, eligible, rate: retained / eligible };
}

function cohorts(facts: Facts, activity: Map<string, number[]>): CohortRow[] {
  const buckets = new Map<string, UserFact[]>();
  for (const user of facts.users) {
    const week = weekStart(user.createdAt);
    const list = buckets.get(week) ?? [];
    list.push(user);
    buckets.set(week, list);
  }
  return [...buckets.keys()]
    .sort()
    .slice(-8)
    .map((week) => {
      const members = buckets.get(week) ?? [];
      const weeks = [1, 2, 3, 4].map((offset) => {
        const start = shiftDay(week, offset * 7);
        const end = shiftDay(start, 7);
        if (Date.parse(`${end}T00:00:00.000Z`) > facts.now.getTime()) return null;
        let retained = 0;
        for (const user of members) {
          const hit = (activity.get(user.id) ?? []).some((time) => {
            const day = new Date(time).toISOString().slice(0, 10);
            return day >= start && day < end;
          });
          if (hit) retained += 1;
        }
        return members.length === 0 ? null : retained / members.length;
      });
      return { week, size: members.length, weeks };
    });
}

function usage(facts: Facts, songs: { at: number }[], ai: { at: number }[], mau: number): Report["usage"] {
  const sessions = facts.events.filter((event) => event.eventName === "session_started");
  const ends = new Map(
    facts.events.filter((event) => event.eventName === "session_ended" && event.sessionId).map((event) => [event.sessionId, Date.parse(event.occurredAt)])
  );
  const lengths: number[] = [];
  for (const start of sessions) {
    if (!start.sessionId) continue;
    const end = ends.get(start.sessionId);
    const began = Date.parse(start.occurredAt);
    if (end == null || end < began) continue;
    lengths.push(end - began);
  }
  const edited = facts.projects.filter((project) => project.updatedAt !== project.createdAt).length;
  return {
    projects: facts.projects.length,
    projectsEdited: edited,
    exports: facts.events.filter((event) => event.eventName === "project_exported").length,
    stemExports: facts.events.filter((event) => event.eventName === "project_exported" && event.metadata.format === "stems").length,
    sessions: sessions.length,
    averageSessionMs: lengths.length === 0 ? null : Math.round(lengths.reduce((sum, value) => sum + value, 0) / lengths.length),
    songsPerActiveUser: mau === 0 ? null : songs.filter((row) => row.at >= facts.now.getTime() - 30 * 86_400_000).length / mau,
    aiPerActiveUser: mau === 0 ? null : ai.filter((row) => row.at >= facts.now.getTime() - 30 * 86_400_000).length / mau,
    songSeries: series(songs.map((row) => row.at), facts.now, 30),
    aiSeries: series(ai.map((row) => row.at), facts.now, 30),
  };
}

function windowedUsers(
  users: UserStat[],
  songs: { userId: string; at: number }[],
  ai: { userId: string; at: number }[],
  events: EventFact[],
  span: Span
): UserStat[] {
  return users
    .map((user) => ({
      ...user,
      songs: songs.filter((row) => row.userId === user.id && inSpan(row.at, span)).length,
      aiActions: ai.filter((row) => row.userId === user.id && inSpan(row.at, span)).length,
      sessions: events.filter(
        (event) =>
          event.userId === user.id &&
          event.eventName === "session_started" &&
          inSpan(Date.parse(event.occurredAt), span)
      ).length,
    }))
    .filter((user) => user.songs + user.aiActions > 0)
    .sort((a, b) => b.songs + b.aiActions - (a.songs + a.aiActions))
    .slice(0, 8);
}

function aiBreakdown(ai: ReturnType<typeof aiTimes>, users: UserStat[]): Report["ai"] {
  const latencies = ai.map((row) => row.latencyMs).filter((value): value is number => value != null);
  const byAction = new Map<string, number>();
  const byProvider = new Map<string, number>();
  for (const row of ai) {
    byAction.set(row.action, (byAction.get(row.action) ?? 0) + 1);
    byProvider.set(row.provider, (byProvider.get(row.provider) ?? 0) + 1);
  }
  return {
    successful: ai.filter((row) => row.success).length,
    failed: ai.filter((row) => !row.success).length,
    averageLatencyMs: latencies.length === 0 ? null : Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length),
    byAction: [...byAction].map(([action, count]) => ({ action, count })).sort((a, b) => b.count - a.count),
    byProvider: [...byProvider].map(([provider, count]) => ({ provider, count })).sort((a, b) => b.count - a.count),
    topUsers: [...users].sort((a, b) => b.aiActions - a.aiActions).slice(0, 8),
    costAvailable: false,
  };
}

function revenue(facts: Facts, users: UserStat[], month: Pair): Report["revenue"] {
  const paying = users.filter((user) => user.paying);
  const byPlan = new Map<string, number>();
  for (const row of facts.entitlements) {
    if (!row.entitled || !CATALOG_MONTHLY_CENTS[row.planId]) continue;
    byPlan.set(row.planId, (byPlan.get(row.planId) ?? 0) + 1);
  }
  const newPaying = facts.subscriptions
    .filter((row) => CATALOG_MONTHLY_CENTS[row.planId])
    .map((row) => Date.parse(row.createdAt));
  const refunds = facts.billingEvents.filter((event) => event.eventType.toLowerCase().includes("refund"));
  const refundAmounts = refunds.map((event) => extractChargeCents(event.payload));
  const cancellations = facts.billingEvents.filter((event) => event.eventType === "subscription.cancelled").length;
  const scheduled = facts.entitlements.filter((row) => row.cancelAtPeriodEnd && row.entitled).length;
  const cashEvents = facts.billingEvents.filter((event) => CASH_EVENT_TYPES.has(event.eventType));
  const days = seriesDays(facts.now, 30);
  const seriesRows = days.map((date) => {
    const start = Date.parse(`${date}T00:00:00.000Z`);
    const slice = cashEvents.filter((event) => {
      const time = Date.parse(event.createdAt);
      return time >= start && time < start + 86_400_000;
    });
    if (slice.length === 0) return { date, cents: 0 };
    const amounts = slice.map((event) => extractChargeCents(event.payload));
    if (amounts.some((amount) => amount == null)) return { date, cents: null };
    return { date, cents: amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0) };
  });
  return {
    catalogMrrCents: catalogMrr(facts.entitlements),
    cashAllTime: cashCollected(facts.billingEvents, 0, facts.now.getTime() + 1),
    cashToday: cashCollected(facts.billingEvents, month.current.end - 86_400_000, month.current.end),
    cashMonth: cashCollected(facts.billingEvents, month.current.start, month.current.end),
    payingUsers: paying.length,
    newPayingUsers: countWindow(newPaying, month),
    cancellations,
    scheduledCancellations: scheduled,
    refunds: {
      count: refunds.length,
      cents: refundAmounts.some((amount) => amount == null) && refunds.length > 0 ? null : refundAmounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0),
    },
    byPlan: [...byPlan].map(([plan, count]) => ({
      plan,
      users: count,
      catalogCents: count * (CATALOG_MONTHLY_CENTS[plan] ?? 0),
    })),
    series: seriesRows,
    payers: paying,
  };
}

function cashCollected(events: BillingEventFact[], start: number, end: number): CashResult {
  const charges = events.filter((event) => {
    if (!CASH_EVENT_TYPES.has(event.eventType)) return false;
    const time = Date.parse(event.createdAt);
    return time >= start && time < end;
  });
  if (charges.length === 0) return { available: true, cents: 0 };
  let cents = 0;
  let parsed = 0;
  for (const event of charges) {
    const amount = extractChargeCents(event.payload);
    if (amount == null) continue;
    cents += amount;
    parsed += 1;
  }
  if (parsed === 0) {
    return { available: false, reason: "Dodo billing events in this period do not include a charge amount." };
  }
  if (parsed < charges.length) {
    return { available: false, reason: "Some Dodo billing events are missing a charge amount, so cash collected is incomplete." };
  }
  return { available: true, cents };
}

function catalogMrr(rows: EntitlementFact[]): number {
  return rows.reduce((sum, row) => {
    if (!row.entitled) return sum;
    return sum + (CATALOG_MONTHLY_CENTS[row.planId] ?? 0);
  }, 0);
}

function errorGroups(facts: Facts, customers: Map<string, string>): ErrorGroup[] {
  const groups = new Map<string, { source: string; title: string; message: string; users: Set<string>; sessions: Set<string>; count: number; first: number; last: number }>();
  const add = (source: string, title: string, message: string, at: string, userId: string | null, sessionId: string | null) => {
    const key = `${source}|${title}|${message}`;
    const time = Date.parse(at);
    const group = groups.get(key) ?? {
      source,
      title,
      message,
      users: new Set<string>(),
      sessions: new Set<string>(),
      count: 0,
      first: time,
      last: time,
    };
    group.count += 1;
    if (userId) group.users.add(userId);
    if (sessionId) group.sessions.add(sessionId);
    group.first = Math.min(group.first, time);
    group.last = Math.max(group.last, time);
    groups.set(key, group);
  };
  for (const job of facts.jobs) {
    if (job.status !== "failed") continue;
    add("generation", job.errorCode || "Generation failed", job.errorCode || "Generation failed", job.finishedAt ?? job.createdAt, job.userId, null);
  }
  for (const event of facts.events) {
    if (event.eventName === "ai_action_failed") {
      const source = stringMeta(event.metadata, "source") || "ai";
      const message = stringMeta(event.metadata, "error") || "AI request failed";
      add(source, actionLabel(stringMeta(event.metadata, "action") || source), message, event.occurredAt, event.userId, event.sessionId);
    }
    if (event.eventName === "error_occurred") {
      const source = stringMeta(event.metadata, "source") || "client";
      const message = stringMeta(event.metadata, "message") || "Client error";
      add(source, "Client error", message, event.occurredAt, event.userId, event.sessionId);
    }
  }
  for (const event of facts.billingEvents) {
    if (event.eventType !== "subscription.failed") continue;
    add("payment", "Payment failed", event.eventType, event.createdAt, billingUserId(event.payload, customers), null);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      source: group.source,
      title: group.title,
      message: group.message,
      users: group.users.size,
      occurrences: group.count,
      sessions: group.sessions.size,
      firstSeen: new Date(group.first).toISOString(),
      lastSeen: new Date(group.last).toISOString(),
    }))
    .sort((a, b) => b.users - a.users || b.occurrences - a.occurrences || Date.parse(b.lastSeen) - Date.parse(a.lastSeen));
}

function recentTimeline(facts: Facts, users: Map<string, UserStat>): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const job of facts.jobs) {
    if (!TERMINAL.has(job.status)) continue;
    const row = jobItem(job);
    const email = users.get(job.userId)?.email;
    items.push({ ...row, detail: email ? `${email}${row.detail ? ` · ${row.detail}` : ""}` : row.detail });
  }
  for (const event of facts.events) {
    if (event.metadata.source === "generation_job") continue;
    const row = eventItem(event);
    const email = event.userId ? users.get(event.userId)?.email : null;
    items.push({ ...row, detail: email ? `${email}${row.detail ? ` · ${row.detail}` : ""}` : row.detail });
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

function series(times: number[], now: Date, days: number): { date: string; count: number }[] {
  const dates = seriesDays(now, days);
  return dates.map((date) => {
    const start = Date.parse(`${date}T00:00:00.000Z`);
    return { date, count: times.filter((time) => time >= start && time < start + 86_400_000).length };
  });
}

function seriesDays(now: Date, days: number): string[] {
  const end = now.toISOString().slice(0, 10);
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) dates.push(shiftDay(end, -i));
  return dates;
}

function shiftDay(day: string, offset: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function weekStart(iso: string): string {
  const date = new Date(iso);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - day + 1);
  return date.toISOString().slice(0, 10);
}

function latency(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const ms = Date.parse(end) - Date.parse(start);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

function latestTime(values: Array<string | null>): string | null {
  let best: number | null = null;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (Number.isNaN(time)) continue;
    if (best == null || time > best) best = time;
  }
  return best == null ? null : new Date(best).toISOString();
}

function stringMeta(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function numberMeta(meta: Record<string, unknown>, key: string): number | null {
  const value = meta[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function groupBilling(events: BillingEventFact[], customers: Map<string, string>): Map<string, BillingEventFact[]> {
  const map = new Map<string, BillingEventFact[]>();
  for (const event of events) {
    const userId = billingUserId(event.payload, customers);
    if (!userId) continue;
    const list = map.get(userId) ?? [];
    list.push(event);
    map.set(userId, list);
  }
  return map;
}

function billingUserId(payload: unknown, customers: Map<string, string>): string | null {
  const meta = findString(payload, "melodex_user_id");
  if (meta && /^[0-9a-f-]{36}$/i.test(meta)) return meta;
  const customerId = findString(payload, "customer_id");
  if (customerId && customers.has(customerId)) return customers.get(customerId) ?? null;
  return null;
}

function findString(value: unknown, key: string, depth = 0): string | null {
  if (!value || typeof value !== "object" || depth > 6) return null;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findString(entry, key, depth + 1);
      if (found) return found;
    }
    return null;
  }
  for (const [name, entry] of Object.entries(value)) {
    if (name === key && typeof entry === "string" && entry.trim()) return entry.trim();
  }
  for (const entry of Object.values(value)) {
    const found = findString(entry, key, depth + 1);
    if (found) return found;
  }
  return null;
}

function findAmount(value: unknown, depth = 0): number | null {
  if (!value || typeof value !== "object" || depth > 6) return null;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findAmount(entry, depth + 1);
      if (found != null) return found;
    }
    return null;
  }
  for (const [name, entry] of Object.entries(value)) {
    if (AMOUNT_KEYS.has(name) && typeof entry === "number") return entry;
  }
  for (const entry of Object.values(value)) {
    const found = findAmount(entry, depth + 1);
    if (found != null) return found;
  }
  return null;
}

function formatCents(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}
