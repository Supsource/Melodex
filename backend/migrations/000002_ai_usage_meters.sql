-- Dual AI usage meters (generation / edit) and canonical period sync.
-- Limits are read from public.plans inside sync_ai_usage_period; callers must not pass counts.

ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS monthly_generations INTEGER NOT NULL DEFAULT 0 CHECK (monthly_generations >= 0),
  ADD COLUMN IF NOT EXISTS monthly_edits INTEGER NOT NULL DEFAULT 0 CHECK (monthly_edits >= 0),
  ADD COLUMN IF NOT EXISTS max_tracks INTEGER CHECK (max_tracks IS NULL OR max_tracks > 0);

UPDATE public.plans SET
  monthly_generations = 10,
  monthly_edits = 30,
  max_tracks = 8,
  monthly_credits = 0,
  updated_at = now()
WHERE id = 'free';

UPDATE public.plans SET
  monthly_generations = 50,
  monthly_edits = 100,
  max_tracks = 15,
  monthly_credits = 50,
  updated_at = now()
WHERE id = 'hobby';

UPDATE public.plans SET
  monthly_generations = 200,
  monthly_edits = 500,
  max_tracks = NULL,
  monthly_credits = 200,
  updated_at = now()
WHERE id = 'creator';

UPDATE public.plans SET
  monthly_generations = 800,
  monthly_edits = 1500,
  max_tracks = NULL,
  monthly_credits = 800,
  updated_at = now()
WHERE id = 'label';

ALTER TABLE public.credit_accounts
  ADD COLUMN IF NOT EXISTS generation_available BIGINT NOT NULL DEFAULT 0 CHECK (generation_available >= 0),
  ADD COLUMN IF NOT EXISTS generation_reserved BIGINT NOT NULL DEFAULT 0 CHECK (generation_reserved >= 0),
  ADD COLUMN IF NOT EXISTS edit_available BIGINT NOT NULL DEFAULT 0 CHECK (edit_available >= 0),
  ADD COLUMN IF NOT EXISTS edit_reserved BIGINT NOT NULL DEFAULT 0 CHECK (edit_reserved >= 0),
  ADD COLUMN IF NOT EXISTS period_start TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS plan_id_at_period TEXT CHECK (plan_id_at_period IS NULL OR plan_id_at_period IN ('free', 'hobby', 'creator', 'label'));

ALTER TABLE public.credit_transactions
  ADD COLUMN IF NOT EXISTS meter TEXT CHECK (meter IS NULL OR meter IN ('generation', 'edit'));

ALTER TABLE public.generation_jobs
  ADD COLUMN IF NOT EXISTS meter TEXT CHECK (meter IS NULL OR meter IN ('generation', 'edit')),
  ADD COLUMN IF NOT EXISTS operation_type TEXT;

CREATE OR REPLACE FUNCTION public.sync_ai_usage_period(
  p_user_id uuid,
  p_plan_id text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_subscription_id uuid,
  p_now timestamptz DEFAULT now()
) RETURNS public.credit_accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gen_limit integer;
  v_edit_limit integer;
  v_key_base text;
  v_key_gen text;
  v_key_edit text;
  v_acct public.credit_accounts%ROWTYPE;
  v_period_end_key text;
  v_month text;
BEGIN
  IF p_plan_id IS NULL OR p_plan_id NOT IN ('free', 'hobby', 'creator', 'label') THEN
    RAISE EXCEPTION 'invalid plan';
  END IF;
  IF p_period_start IS NULL OR p_period_end IS NULL THEN
    RAISE EXCEPTION 'period bounds required';
  END IF;

  SELECT monthly_generations, monthly_edits
    INTO v_gen_limit, v_edit_limit
  FROM public.plans
  WHERE id = p_plan_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown plan';
  END IF;

  INSERT INTO public.credit_accounts (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_acct FROM public.credit_accounts WHERE user_id = p_user_id FOR UPDATE;

  IF p_plan_id = 'free' OR p_subscription_id IS NULL THEN
    v_month := to_char((p_period_start AT TIME ZONE 'UTC'), 'YYYY-MM');
    v_key_base := 'usage_period:' || p_user_id::text || ':free:cal:' || v_month;
  ELSE
    v_period_end_key := to_char((p_period_end AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
    v_key_base := 'usage_period:' || p_user_id::text || ':' || p_plan_id || ':' || p_subscription_id::text || ':' || v_period_end_key;
  END IF;
  v_key_gen := v_key_base;
  v_key_edit := v_key_base || ':edit';

  PERFORM 1 FROM public.credit_transactions WHERE idempotency_key = v_key_gen;
  IF FOUND THEN
    PERFORM 1 FROM public.credit_transactions WHERE idempotency_key = v_key_edit;
    IF NOT FOUND THEN
      INSERT INTO public.credit_transactions (
        user_id, type, amount, available_delta, reserved_delta, idempotency_key, generation_job_id, subscription_id, reason, meter
      ) VALUES (
        p_user_id, 'grant_period', v_edit_limit, 0, 0, v_key_edit, NULL, p_subscription_id, 'usage period grant', 'edit'
      )
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
    SELECT * INTO v_acct FROM public.credit_accounts WHERE user_id = p_user_id;
    RETURN v_acct;
  END IF;

  IF v_acct.generation_available > 0 THEN
    INSERT INTO public.credit_transactions (
      user_id, type, amount, available_delta, reserved_delta, idempotency_key, subscription_id, reason, meter
    ) VALUES (
      p_user_id, 'expire_period', v_acct.generation_available, -v_acct.generation_available, 0,
      v_key_gen || ':expire', p_subscription_id, 'expire previous generation period', 'generation'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;
  IF v_acct.generation_reserved > 0 THEN
    INSERT INTO public.credit_transactions (
      user_id, type, amount, available_delta, reserved_delta, idempotency_key, subscription_id, reason, meter
    ) VALUES (
      p_user_id, 'expire_period', v_acct.generation_reserved, 0, -v_acct.generation_reserved,
      v_key_gen || ':expire_reserved', p_subscription_id, 'expire previous generation reservations', 'generation'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;
  IF v_acct.edit_available > 0 THEN
    INSERT INTO public.credit_transactions (
      user_id, type, amount, available_delta, reserved_delta, idempotency_key, subscription_id, reason, meter
    ) VALUES (
      p_user_id, 'expire_period', v_acct.edit_available, -v_acct.edit_available, 0,
      v_key_edit || ':expire', p_subscription_id, 'expire previous edit period', 'edit'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;
  IF v_acct.edit_reserved > 0 THEN
    INSERT INTO public.credit_transactions (
      user_id, type, amount, available_delta, reserved_delta, idempotency_key, subscription_id, reason, meter
    ) VALUES (
      p_user_id, 'expire_period', v_acct.edit_reserved, 0, -v_acct.edit_reserved,
      v_key_edit || ':expire_reserved', p_subscription_id, 'expire previous edit reservations', 'edit'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  UPDATE public.credit_accounts SET
    generation_available = v_gen_limit,
    generation_reserved = 0,
    edit_available = v_edit_limit,
    edit_reserved = 0,
    available = v_gen_limit,
    reserved = 0,
    lifetime_granted = lifetime_granted + v_gen_limit + v_edit_limit,
    period_start = p_period_start,
    period_end = p_period_end,
    plan_id_at_period = p_plan_id,
    updated_at = COALESCE(p_now, now())
  WHERE user_id = p_user_id;

  INSERT INTO public.credit_transactions (
    user_id, type, amount, available_delta, reserved_delta, idempotency_key, generation_job_id, subscription_id, reason, meter
  ) VALUES (
    p_user_id, 'grant_period', v_gen_limit, v_gen_limit, 0, v_key_gen, NULL, p_subscription_id, 'usage period grant', 'generation'
  )
  ON CONFLICT (idempotency_key) DO NOTHING;
  INSERT INTO public.credit_transactions (
    user_id, type, amount, available_delta, reserved_delta, idempotency_key, generation_job_id, subscription_id, reason, meter
  ) VALUES (
    p_user_id, 'grant_period', v_edit_limit, v_edit_limit, 0, v_key_edit, NULL, p_subscription_id, 'usage period grant', 'edit'
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  SELECT * INTO v_acct FROM public.credit_accounts WHERE user_id = p_user_id;
  RETURN v_acct;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_ai_usage_period(uuid, text, timestamptz, timestamptz, uuid, timestamptz) FROM PUBLIC;
DO $$
BEGIN
  GRANT EXECUTE ON FUNCTION public.sync_ai_usage_period(uuid, text, timestamptz, timestamptz, uuid, timestamptz) TO service_role;
EXCEPTION
  WHEN undefined_object THEN
    NULL;
END $$;
