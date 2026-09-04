-- Melodex control-plane tables (local + shared DDL).
-- RLS policies live in the Supabase copy of this migration.

CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);

CREATE TABLE IF NOT EXISTS public.plans (
  id               TEXT PRIMARY KEY CHECK (id IN ('free', 'hobby', 'creator', 'label')),
  label            TEXT NOT NULL,
  active           BOOLEAN NOT NULL DEFAULT true,
  dodo_product_id  TEXT,
  monthly_credits  INTEGER NOT NULL DEFAULT 0 CHECK (monthly_credits >= 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.plans (id, label, active, monthly_credits) VALUES
  ('free', 'Free', true, 0),
  ('hobby', 'Hobby', true, 50),
  ('creator', 'Creator', true, 250),
  ('label', 'Label', true, 1000)
ON CONFLICT (id) DO UPDATE SET
  label = EXCLUDED.label,
  monthly_credits = EXCLUDED.monthly_credits,
  updated_at = now();

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.generation_jobs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id       UUID,
  kind             TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN (
                     'pending', 'reserved', 'running', 'completed', 'failed'
                   )),
  provider         TEXT NOT NULL DEFAULT 'local',
  credit_cost      INTEGER NOT NULL DEFAULT 1 CHECK (credit_cost = 1),
  idempotency_key  TEXT,
  request_hash     TEXT,
  error_code       TEXT,
  started_at       TIMESTAMPTZ,
  finished_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_generation_jobs_user_idempotency
  ON public.generation_jobs(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_generation_jobs_user_created
  ON public.generation_jobs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.credit_accounts (
  user_id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  available         BIGINT NOT NULL DEFAULT 0 CHECK (available >= 0),
  reserved          BIGINT NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  lifetime_granted  BIGINT NOT NULL DEFAULT 0 CHECK (lifetime_granted >= 0),
  period_end        TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type             TEXT NOT NULL CHECK (type IN (
                     'grant_period', 'grant_manual', 'reserve', 'commit',
                     'release', 'refund', 'expire_period', 'adjust'
                   )),
  amount           BIGINT NOT NULL CHECK (amount > 0),
  available_delta  BIGINT NOT NULL,
  reserved_delta   BIGINT NOT NULL,
  idempotency_key  TEXT NOT NULL UNIQUE,
  generation_job_id UUID REFERENCES public.generation_jobs(id) ON DELETE SET NULL,
  subscription_id  UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  reason           TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_credit_transactions_user_created
  ON public.credit_transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.usage_events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind               TEXT NOT NULL,
  units              INTEGER NOT NULL DEFAULT 1 CHECK (units > 0),
  generation_job_id  UUID REFERENCES public.generation_jobs(id) ON DELETE SET NULL,
  period_end         TIMESTAMPTZ,
  metadata           JSONB NOT NULL DEFAULT '{}',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_usage_events_user_created
  ON public.usage_events(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.projects (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  local_project_id  TEXT NOT NULL,
  name              TEXT NOT NULL DEFAULT 'Untitled',
  bpm               INTEGER,
  key               TEXT,
  last_opened_at    TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, local_project_id)
);

CREATE INDEX IF NOT EXISTS idx_projects_owner
  ON public.projects(owner_id, updated_at DESC);

ALTER TABLE public.generation_jobs
  DROP CONSTRAINT IF EXISTS generation_jobs_project_id_fkey;
ALTER TABLE public.generation_jobs
  ADD CONSTRAINT generation_jobs_project_id_fkey
  FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;
