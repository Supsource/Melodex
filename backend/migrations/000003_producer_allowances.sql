-- Producer plan, three AI meters, and updated allowances.
-- Historical credit_transactions rows are kept. A new period grants the new limits.
-- Existing periods keep song/edit balances and receive a MIDI grant if they do not have one yet.

ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS monthly_midi_generations INTEGER NOT NULL DEFAULT 0 CHECK (monthly_midi_generations >= 0);

ALTER TABLE public.credit_accounts
  ADD COLUMN IF NOT EXISTS midi_available BIGINT NOT NULL DEFAULT 0 CHECK (midi_available >= 0),
  ADD COLUMN IF NOT EXISTS midi_reserved BIGINT NOT NULL DEFAULT 0 CHECK (midi_reserved >= 0);

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n.nspname AS schema_name, c.relname AS table_name, con.conname
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.contype = 'c'
      AND n.nspname = 'public'
      AND (
        pg_get_constraintdef(con.oid) LIKE '%''label''%'
        OR pg_get_constraintdef(con.oid) LIKE '%''generation''%'
      )
  LOOP
    EXECUTE format('ALTER TABLE %I.%I DROP CONSTRAINT %I', r.schema_name, r.table_name, r.conname);
  END LOOP;
END $$;

INSERT INTO public.plans (id, label, active, monthly_credits, monthly_generations, monthly_midi_generations, monthly_edits, max_tracks)
VALUES ('producer', 'Producer', true, 250, 250, 750, 4000, 64)
ON CONFLICT (id) DO UPDATE SET
  label = EXCLUDED.label,
  active = true,
  monthly_credits = EXCLUDED.monthly_credits,
  monthly_generations = EXCLUDED.monthly_generations,
  monthly_midi_generations = EXCLUDED.monthly_midi_generations,
  monthly_edits = EXCLUDED.monthly_edits,
  max_tracks = EXCLUDED.max_tracks,
  updated_at = now();

UPDATE public.subscriptions SET plan_id = 'producer', updated_at = now() WHERE plan_id = 'label';
UPDATE public.user_entitlements SET plan_id = 'producer', updated_at = now() WHERE plan_id = 'label';
UPDATE public.credit_accounts SET plan_id_at_period = 'producer' WHERE plan_id_at_period = 'label';

-- Period grant keys include the plan id. Keep the current period by renaming label → producer
-- so the next sync finds the existing grants instead of expiring and re-granting.
UPDATE public.credit_transactions
SET idempotency_key = replace(idempotency_key, ':label:', ':producer:')
WHERE idempotency_key LIKE 'usage_period:%:label:%';

DELETE FROM public.plans WHERE id = 'label';

UPDATE public.plans SET
  label = 'Free',
  monthly_generations = 2,
  monthly_midi_generations = 5,
  monthly_edits = 15,
  max_tracks = 8,
  monthly_credits = 2,
  updated_at = now()
WHERE id = 'free';

UPDATE public.plans SET
  label = 'Hobby',
  monthly_generations = 50,
  monthly_midi_generations = 100,
  monthly_edits = 500,
  max_tracks = 16,
  monthly_credits = 50,
  updated_at = now()
WHERE id = 'hobby';

UPDATE public.plans SET
  label = 'Creator',
  monthly_generations = 120,
  monthly_midi_generations = 300,
  monthly_edits = 1500,
  max_tracks = 32,
  monthly_credits = 120,
  updated_at = now()
WHERE id = 'creator';

ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS plans_id_check;
ALTER TABLE public.plans
  ADD CONSTRAINT plans_id_check CHECK (id IN ('free', 'hobby', 'creator', 'producer'));
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_id_check;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_plan_id_check CHECK (plan_id IN ('free', 'hobby', 'creator', 'producer'));
ALTER TABLE public.user_entitlements DROP CONSTRAINT IF EXISTS user_entitlements_plan_id_check;
ALTER TABLE public.user_entitlements
  ADD CONSTRAINT user_entitlements_plan_id_check CHECK (plan_id IN ('free', 'hobby', 'creator', 'producer'));
ALTER TABLE public.credit_accounts DROP CONSTRAINT IF EXISTS credit_accounts_plan_id_at_period_check;
ALTER TABLE public.credit_accounts
  ADD CONSTRAINT credit_accounts_plan_id_at_period_check CHECK (
    plan_id_at_period IS NULL OR plan_id_at_period IN ('free', 'hobby', 'creator', 'producer')
  );
ALTER TABLE public.credit_transactions DROP CONSTRAINT IF EXISTS credit_transactions_meter_check;
ALTER TABLE public.credit_transactions
  ADD CONSTRAINT credit_transactions_meter_check CHECK (
    meter IS NULL OR meter IN ('generation', 'song', 'midi', 'edit')
  );
ALTER TABLE public.generation_jobs DROP CONSTRAINT IF EXISTS generation_jobs_meter_check;
ALTER TABLE public.generation_jobs
  ADD CONSTRAINT generation_jobs_meter_check CHECK (
    meter IS NULL OR meter IN ('generation', 'song', 'midi', 'edit')
  );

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
  v_midi_limit integer;
  v_edit_limit integer;
  v_key_base text;
  v_key_gen text;
  v_key_midi text;
  v_key_edit text;
  v_acct public.credit_accounts%ROWTYPE;
  v_period_end_key text;
  v_month text;
BEGIN
  IF p_plan_id IS NULL OR p_plan_id NOT IN ('free', 'hobby', 'creator', 'producer') THEN
    RAISE EXCEPTION 'invalid plan';
  END IF;
  IF p_period_start IS NULL OR p_period_end IS NULL THEN
    RAISE EXCEPTION 'period bounds required';
  END IF;

  SELECT monthly_generations, monthly_midi_generations, monthly_edits
    INTO v_gen_limit, v_midi_limit, v_edit_limit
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
  v_key_midi := v_key_base || ':midi';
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
    PERFORM 1 FROM public.credit_transactions WHERE idempotency_key = v_key_midi;
    IF NOT FOUND THEN
      UPDATE public.credit_accounts SET
        midi_available = v_midi_limit,
        midi_reserved = 0,
        updated_at = COALESCE(p_now, now())
      WHERE user_id = p_user_id;
      INSERT INTO public.credit_transactions (
        user_id, type, amount, available_delta, reserved_delta, idempotency_key, generation_job_id, subscription_id, reason, meter
      ) VALUES (
        p_user_id, 'grant_period', v_midi_limit, v_midi_limit, 0, v_key_midi, NULL, p_subscription_id, 'usage period grant', 'midi'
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
      v_key_gen || ':expire', p_subscription_id, 'expire previous generation period', 'song'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;
  IF v_acct.generation_reserved > 0 THEN
    INSERT INTO public.credit_transactions (
      user_id, type, amount, available_delta, reserved_delta, idempotency_key, subscription_id, reason, meter
    ) VALUES (
      p_user_id, 'expire_period', v_acct.generation_reserved, 0, -v_acct.generation_reserved,
      v_key_gen || ':expire_reserved', p_subscription_id, 'expire previous generation reservations', 'song'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;
  IF v_acct.midi_available > 0 THEN
    INSERT INTO public.credit_transactions (
      user_id, type, amount, available_delta, reserved_delta, idempotency_key, subscription_id, reason, meter
    ) VALUES (
      p_user_id, 'expire_period', v_acct.midi_available, -v_acct.midi_available, 0,
      v_key_midi || ':expire', p_subscription_id, 'expire previous midi period', 'midi'
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;
  IF v_acct.midi_reserved > 0 THEN
    INSERT INTO public.credit_transactions (
      user_id, type, amount, available_delta, reserved_delta, idempotency_key, subscription_id, reason, meter
    ) VALUES (
      p_user_id, 'expire_period', v_acct.midi_reserved, 0, -v_acct.midi_reserved,
      v_key_midi || ':expire_reserved', p_subscription_id, 'expire previous midi reservations', 'midi'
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
    midi_available = v_midi_limit,
    midi_reserved = 0,
    edit_available = v_edit_limit,
    edit_reserved = 0,
    available = v_gen_limit,
    reserved = 0,
    lifetime_granted = lifetime_granted + v_gen_limit + v_midi_limit + v_edit_limit,
    period_start = p_period_start,
    period_end = p_period_end,
    plan_id_at_period = p_plan_id,
    updated_at = COALESCE(p_now, now())
  WHERE user_id = p_user_id;

  INSERT INTO public.credit_transactions (
    user_id, type, amount, available_delta, reserved_delta, idempotency_key, generation_job_id, subscription_id, reason, meter
  ) VALUES (
    p_user_id, 'grant_period', v_gen_limit, v_gen_limit, 0, v_key_gen, NULL, p_subscription_id, 'usage period grant', 'song'
  )
  ON CONFLICT (idempotency_key) DO NOTHING;
  INSERT INTO public.credit_transactions (
    user_id, type, amount, available_delta, reserved_delta, idempotency_key, generation_job_id, subscription_id, reason, meter
  ) VALUES (
    p_user_id, 'grant_period', v_midi_limit, v_midi_limit, 0, v_key_midi, NULL, p_subscription_id, 'usage period grant', 'midi'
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
