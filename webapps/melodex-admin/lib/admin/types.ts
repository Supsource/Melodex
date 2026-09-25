export type AdminUser = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  plan: string;
  auth_provider: string;
  created_at: string;
  last_sign_in_at: string | null;
};

export type ActivityEvent = {
  id: string;
  user_id: string | null;
  event_type: string;
  metadata: Record<string, unknown>;
  created_at: string;
  user?: {
    email: string | null;
    full_name: string | null;
  } | null;
};

export type ServiceHealth = {
  service_name: string;
  status: "healthy" | "degraded" | "down" | "unknown";
  latency_ms: number | null;
  last_checked: string;
  metadata: Record<string, unknown>;
};

export type PlatformMetrics = {
  total_users: number;
  active_users_7d: number;
  active_users_30d: number;
  new_users_week: number;
  new_users_month: number;
  plan_distribution: Record<string, number>;
  signups_by_day: { date: string; count: number }[];
};

export type PlanName = "free" | "hobby" | "creator" | "producer";

export const PLAN_PRICES: Record<string, number> = {
  free: 0,
  hobby: 20,
  creator: 45,
  producer: 100,
  label: 100,
};

export const PLAN_COLORS: Record<string, string> = {
  free: "#5c5954",
  hobby: "#c4a574",
  creator: "#6b8a6b",
  producer: "#7a6b8a",
  label: "#7a6b8a",
};

export const EVENT_TYPE_CONFIG: Record<
  string,
  { label: string; icon: string; color: string }
> = {
  signup: { label: "Signed up", icon: "UserPlus", color: "#6b8a6b" },
  login: { label: "Logged in", icon: "LogIn", color: "#c4a574" },
  project_created: {
    label: "Project created",
    icon: "FolderPlus",
    color: "#6b8a6b",
  },
  ai_generation: {
    label: "AI generation",
    icon: "Sparkles",
    color: "#c4a574",
  },
  export: { label: "Exported", icon: "Download", color: "#7a8a6b" },
  plan_upgrade: { label: "Plan upgraded", icon: "ArrowUp", color: "#6b8a6b" },
  plan_downgrade: {
    label: "Plan downgraded",
    icon: "ArrowDown",
    color: "#b3402e",
  },
  project_deleted: {
    label: "Project deleted",
    icon: "Trash2",
    color: "#b3402e",
  },
};

export const SERVICES = [
  { name: "Tansen AI", key: "tansen" },
  { name: "Audio Analysis", key: "audio-analysis" },
  { name: "MIDI Transcription", key: "midi-transcription" },
  { name: "Stem Separation", key: "stem-separation" },
  { name: "Supabase", key: "supabase" },
] as const;
