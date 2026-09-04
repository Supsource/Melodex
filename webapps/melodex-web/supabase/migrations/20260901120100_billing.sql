-- Melodex billing + desktop auth
-- Run via Supabase SQL editor or `supabase db push`.

-- ── desktop_auth_codes ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.desktop_auth_codes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash        TEXT NOT NULL UNIQUE,
  code_challenge   TEXT NOT NULL,
  user_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_ciphertext TEXT NOT NULL,
  expires_at       TIMESTAMPTZ NOT NULL,
  used_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_desktop_auth_codes_expires_at
  ON public.desktop_auth_codes(expires_at);

ALTER TABLE public.desktop_auth_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.desktop_auth_codes FROM anon, authenticated;

-- ── billing_customers ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.billing_customers (
  user_id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  dodo_customer_id TEXT NOT NULL UNIQUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.billing_customers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own billing customer" ON public.billing_customers;
CREATE POLICY "Users can read own billing customer"
  ON public.billing_customers FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- ── subscriptions ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dodo_subscription_id      TEXT NOT NULL UNIQUE,
  dodo_product_id           TEXT,
  plan_id                   TEXT NOT NULL CHECK (plan_id IN ('free', 'hobby', 'creator', 'label')),
  dodo_status               TEXT NOT NULL,
  cancel_at_next_billing    BOOLEAN NOT NULL DEFAULT false,
  current_period_end        TIMESTAMPTZ,
  is_entitling              BOOLEAN NOT NULL DEFAULT false,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id
  ON public.subscriptions(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_one_entitling_per_user
  ON public.subscriptions(user_id)
  WHERE is_entitling;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own subscriptions" ON public.subscriptions;
CREATE POLICY "Users can read own subscriptions"
  ON public.subscriptions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- ── user_entitlements ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_entitlements (
  user_id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  subscription_id      UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  plan_id              TEXT NOT NULL CHECK (plan_id IN ('free', 'hobby', 'creator', 'label')),
  entitled             BOOLEAN NOT NULL DEFAULT false,
  status               TEXT NOT NULL,
  current_period_end   TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own entitlement" ON public.user_entitlements;
CREATE POLICY "Users can read own entitlement"
  ON public.user_entitlements FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- ── billing_events ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.billing_events (
  webhook_id   TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  payload      JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_billing_events_created_at
  ON public.billing_events(created_at DESC);

ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_events FROM anon, authenticated;
