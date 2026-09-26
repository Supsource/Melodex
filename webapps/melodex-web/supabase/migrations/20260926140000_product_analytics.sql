-- Product analytics for the admin dashboard.
-- Metered generations stay in generation_jobs. These tables only cover
-- signals that table does not already store: sessions, exports, client
-- errors, and AI calls that never create a generation job (chat, Lyria, Mirelo).
-- Presence heartbeats update user_presence and are not written as events.
-- The admin app reads these tables with the Supabase service role. It does
-- not add a security-definer RPC. RLS with no policies blocks anon and
-- authenticated clients. service_role bypasses RLS when that role exists.

ALTER TABLE public.generation_jobs
  ADD COLUMN IF NOT EXISTS prompt_excerpt TEXT;

CREATE TABLE IF NOT EXISTS public.product_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  session_id  TEXT,
  project_id  UUID,
  event_name  TEXT NOT NULL CHECK (event_name IN (
                'app_opened',
                'session_started',
                'session_ended',
                'ai_action_completed',
                'ai_action_failed',
                'project_exported',
                'error_occurred'
              )),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_product_events_occurred
  ON public.product_events (occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_events_user_occurred
  ON public.product_events (user_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_events_name_occurred
  ON public.product_events (event_name, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.user_presence (
  user_id      UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id   TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  activity     TEXT NOT NULL DEFAULT 'idle'
);

ALTER TABLE public.product_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_presence ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON TABLE public.product_events FROM anon';
    EXECUTE 'REVOKE ALL ON TABLE public.user_presence FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON TABLE public.product_events FROM authenticated';
    EXECUTE 'REVOKE ALL ON TABLE public.user_presence FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.product_events TO service_role';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_presence TO service_role';
  END IF;
END $$;
