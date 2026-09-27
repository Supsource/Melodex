-- New catalog prices and allowances. Open periods keep current balances.
-- The next period grant reads these rows via sync_ai_usage_period.

UPDATE public.plans SET
  label = 'Free',
  monthly_generations = 2,
  monthly_midi_generations = 5,
  monthly_edits = 20,
  max_tracks = NULL,
  monthly_credits = 2,
  updated_at = now()
WHERE id = 'free';

UPDATE public.plans SET
  label = 'Hobby',
  monthly_generations = 10,
  monthly_midi_generations = 30,
  monthly_edits = 100,
  max_tracks = NULL,
  monthly_credits = 10,
  updated_at = now()
WHERE id = 'hobby';

UPDATE public.plans SET
  label = 'Creator',
  monthly_generations = 30,
  monthly_midi_generations = 100,
  monthly_edits = 200,
  max_tracks = NULL,
  monthly_credits = 30,
  updated_at = now()
WHERE id = 'creator';

UPDATE public.plans SET
  label = 'Producer',
  monthly_generations = 60,
  monthly_midi_generations = 200,
  monthly_edits = 500,
  max_tracks = NULL,
  monthly_credits = 60,
  updated_at = now()
WHERE id = 'producer';
