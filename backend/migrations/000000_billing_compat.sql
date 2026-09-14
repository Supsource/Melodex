-- Compatibility layer so local Postgres can apply control-plane migrations.
-- On Supabase these tables already exist from 20260901_billing.sql.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);

CREATE TABLE IF NOT EXISTS public.billing_customers (
  user_id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  dodo_customer_id TEXT NOT NULL UNIQUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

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

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_one_entitling_per_user
  ON public.subscriptions(user_id) WHERE is_entitling;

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

CREATE TABLE IF NOT EXISTS public.billing_events (
  webhook_id   TEXT PRIMARY KEY,
  event_type   TEXT NOT NULL,
  payload      JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
