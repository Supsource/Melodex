-- ============================================================
-- Melodex Admin Panel — Supabase Migration
-- ============================================================
-- Run this in the Supabase SQL Editor or via `supabase db push`.
-- Creates tables, RLS policies, and helper functions for the
-- admin monitor panel.
-- ============================================================

-- ── 1. activity_log ─────────────────────────────────────────
-- Stores platform-wide events (sign-ups, logins, AI usage, etc.)

CREATE TABLE IF NOT EXISTS activity_log (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  metadata   JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_log_created_at
  ON activity_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_log_user_id
  ON activity_log(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_log_event_type
  ON activity_log(event_type);

-- ── 2. service_health ───────────────────────────────────────
-- Tracks microservice & AI model health status.

CREATE TABLE IF NOT EXISTS service_health (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_name  TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'unknown'
                CHECK (status IN ('healthy', 'degraded', 'down', 'unknown')),
  latency_ms    INTEGER,
  last_checked  TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata      JSONB DEFAULT '{}'
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_service_health_name
  ON service_health(service_name);

-- Seed default service entries
INSERT INTO service_health (service_name, status) VALUES
  ('tansen', 'unknown'),
  ('audio-analysis', 'unknown'),
  ('midi-transcription', 'unknown'),
  ('stem-separation', 'unknown'),
  ('supabase', 'unknown')
ON CONFLICT (service_name) DO NOTHING;

-- ── 3. Row-Level Security ───────────────────────────────────
-- Only authenticated users with admin role can read admin data.
-- We use a helper function to check the role from user_metadata.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT (
    SELECT raw_user_meta_data->>'role' FROM auth.users WHERE id = auth.uid()
  ) IN ('admin', 'super_admin');
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- activity_log — admins can read all, anyone can insert (for logging)
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read all activity" ON activity_log;
CREATE POLICY "Admins can read all activity"
  ON activity_log FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can insert activity" ON activity_log;
CREATE POLICY "Authenticated users can insert activity"
  ON activity_log FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- service_health — admins can read and update
ALTER TABLE service_health ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read service health" ON service_health;
CREATE POLICY "Admins can read service health"
  ON service_health FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update service health" ON service_health;
CREATE POLICY "Admins can update service health"
  ON service_health FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert service health" ON service_health;
CREATE POLICY "Admins can insert service health"
  ON service_health FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- ── 4. Platform Metrics RPC ─────────────────────────────────
-- Aggregated metrics for the admin overview dashboard.

CREATE OR REPLACE FUNCTION public.get_platform_metrics()
RETURNS JSONB AS $$
  SELECT jsonb_build_object(
    'total_users', (SELECT count(*) FROM auth.users),
    'active_users_7d', (
      SELECT count(*) FROM auth.users
      WHERE last_sign_in_at > now() - interval '7 days'
    ),
    'active_users_30d', (
      SELECT count(*) FROM auth.users
      WHERE last_sign_in_at > now() - interval '30 days'
    ),
    'new_users_week', (
      SELECT count(*) FROM auth.users
      WHERE created_at > now() - interval '7 days'
    ),
    'new_users_month', (
      SELECT count(*) FROM auth.users
      WHERE created_at > now() - interval '30 days'
    ),
    'plan_distribution', (
      SELECT coalesce(
        jsonb_object_agg(sub.plan, sub.cnt),
        '{}'::jsonb
      )
      FROM (
        SELECT
          coalesce(raw_user_meta_data->>'plan', 'free') AS plan,
          count(*) AS cnt
        FROM auth.users
        GROUP BY 1
      ) sub
    ),
    'signups_by_day', (
      SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
      FROM (
        SELECT
          to_char(created_at, 'YYYY-MM-DD') AS date,
          count(*) AS count
        FROM auth.users
        WHERE created_at > now() - interval '30 days'
        GROUP BY to_char(created_at, 'YYYY-MM-DD')
        ORDER BY date
      ) t
    )
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ── 5. Grant execute to authenticated users ─────────────────
GRANT EXECUTE ON FUNCTION public.get_platform_metrics() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
