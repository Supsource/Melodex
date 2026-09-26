package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/store"
)

func (s *Store) GetPlan(ctx context.Context, id domain.PlanID) (domain.Plan, error) {
	var p domain.Plan
	var dodo string
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT id, label, active, COALESCE(dodo_product_id, ''), monthly_credits,
			COALESCE(monthly_generations, 0), COALESCE(monthly_midi_generations, 0), COALESCE(monthly_edits, 0), max_tracks
		FROM plans WHERE id = $1`, string(id)).Scan(
		&p.ID, &p.Label, &p.Active, &dodo, &p.MonthlyCredits,
		&p.MonthlyGenerations, &p.MonthlyMidi, &p.MonthlyEdits, &p.MaxTracks)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Plan{}, store.ErrNotFound
	}
	p.DodoProductID = dodo
	return p, err
}

func (s *Store) EnsureUser(ctx context.Context, userID uuid.UUID) error {
	_, err := s.exec(ctx).Exec(ctx, `INSERT INTO auth.users (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`, userID)
	return err
}

func (s *Store) UpsertCustomer(ctx context.Context, userID uuid.UUID, dodoCustomerID string) error {
	if err := s.EnsureUser(ctx, userID); err != nil {
		return err
	}
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO billing_customers (user_id, dodo_customer_id)
		VALUES ($1, $2)
		ON CONFLICT (user_id) DO UPDATE SET dodo_customer_id = EXCLUDED.dodo_customer_id, updated_at = now()`,
		userID, dodoCustomerID)
	return err
}

func (s *Store) CustomerIDByUser(ctx context.Context, userID uuid.UUID) (string, bool, error) {
	var id string
	err := s.exec(ctx).QueryRow(ctx, `SELECT dodo_customer_id FROM billing_customers WHERE user_id = $1`, userID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	return id, err == nil, err
}

func (s *Store) UserByDodoCustomer(ctx context.Context, dodoCustomerID string) (uuid.UUID, bool, error) {
	var id uuid.UUID
	err := s.exec(ctx).QueryRow(ctx, `SELECT user_id FROM billing_customers WHERE dodo_customer_id = $1`, dodoCustomerID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.UUID{}, false, nil
	}
	return id, err == nil, err
}

func (s *Store) UpsertSubscription(ctx context.Context, row store.SubscriptionRow) (uuid.UUID, error) {
	if err := s.EnsureUser(ctx, row.UserID); err != nil {
		return uuid.Nil, err
	}
	var id uuid.UUID
	err := s.exec(ctx).QueryRow(ctx, `
		INSERT INTO subscriptions (
			user_id, dodo_subscription_id, dodo_product_id, plan_id, dodo_status,
			cancel_at_next_billing, current_period_start, current_period_end, is_entitling, updated_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,now())
		ON CONFLICT (dodo_subscription_id) DO UPDATE SET
			dodo_product_id = EXCLUDED.dodo_product_id,
			plan_id = EXCLUDED.plan_id,
			dodo_status = EXCLUDED.dodo_status,
			cancel_at_next_billing = EXCLUDED.cancel_at_next_billing,
			current_period_start = EXCLUDED.current_period_start,
			current_period_end = EXCLUDED.current_period_end,
			updated_at = now()
		RETURNING id`,
		row.UserID, row.DodoSubscriptionID, nullIfEmpty(row.DodoProductID), string(row.PlanID), row.DodoStatus,
		row.CancelAtNextBilling, row.CurrentPeriodStart, row.CurrentPeriodEnd,
	).Scan(&id)
	return id, err
}

func (s *Store) ClearEntitling(ctx context.Context, userID uuid.UUID, except uuid.UUID) error {
	_, err := s.exec(ctx).Exec(ctx, `
		UPDATE subscriptions SET is_entitling = false, updated_at = now()
		WHERE user_id = $1 AND id <> $2`, userID, except)
	return err
}

func (s *Store) SetEntitling(ctx context.Context, subscriptionID uuid.UUID, entitling bool) error {
	_, err := s.exec(ctx).Exec(ctx, `UPDATE subscriptions SET is_entitling = $2, updated_at = now() WHERE id = $1`, subscriptionID, entitling)
	return err
}

func (s *Store) EntitlingSubscription(ctx context.Context, userID uuid.UUID) (*store.SubscriptionRow, error) {
	var row store.SubscriptionRow
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT id, user_id, dodo_subscription_id, COALESCE(dodo_product_id,''), plan_id, dodo_status,
			cancel_at_next_billing, current_period_start, current_period_end, is_entitling
		FROM subscriptions WHERE user_id = $1 AND is_entitling = true`, userID).Scan(
		&row.ID, &row.UserID, &row.DodoSubscriptionID, &row.DodoProductID, &row.PlanID, &row.DodoStatus,
		&row.CancelAtNextBilling, &row.CurrentPeriodStart, &row.CurrentPeriodEnd, &row.IsEntitling,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &row, nil
}

func (s *Store) UpsertUserEntitlement(ctx context.Context, userID uuid.UUID, subID *uuid.UUID, ent domain.Entitlement) error {
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO user_entitlements (user_id, subscription_id, plan_id, entitled, status, current_period_end, cancel_at_period_end, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,now())
		ON CONFLICT (user_id) DO UPDATE SET
			subscription_id = EXCLUDED.subscription_id,
			plan_id = EXCLUDED.plan_id,
			entitled = EXCLUDED.entitled,
			status = EXCLUDED.status,
			current_period_end = EXCLUDED.current_period_end,
			cancel_at_period_end = EXCLUDED.cancel_at_period_end,
			updated_at = now()`,
		userID, subID, string(ent.PlanID), ent.Entitled, string(ent.Status), ent.CurrentPeriodEnd, ent.CancelAtPeriodEnd)
	return err
}

func (s *Store) InsertBillingEvent(ctx context.Context, webhookID, eventType string, payload []byte) (bool, error) {
	if len(payload) == 0 {
		payload = []byte(`{}`)
	}
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO billing_events (webhook_id, event_type, payload) VALUES ($1,$2,$3::jsonb)`,
		webhookID, eventType, payload)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return false, nil
		}
		return false, err
	}
	return true, nil
}

func (s *Store) EnsureCreditAccount(ctx context.Context, userID uuid.UUID) error {
	if err := s.EnsureUser(ctx, userID); err != nil {
		return err
	}
	_, err := s.exec(ctx).Exec(ctx, `INSERT INTO credit_accounts (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, userID)
	return err
}

func (s *Store) LockCreditAccount(ctx context.Context, userID uuid.UUID) (store.CreditAccount, error) {
	if err := s.EnsureCreditAccount(ctx, userID); err != nil {
		return store.CreditAccount{}, err
	}
	var acct store.CreditAccount
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT user_id, available, reserved, lifetime_granted, period_start, period_end,
			generation_available, generation_reserved, midi_available, midi_reserved, edit_available, edit_reserved, COALESCE(plan_id_at_period, '')
		FROM credit_accounts WHERE user_id = $1 FOR UPDATE`, userID).Scan(
		&acct.UserID, &acct.Available, &acct.Reserved, &acct.LifetimeGranted, &acct.PeriodStart, &acct.PeriodEnd,
		&acct.GenerationAvailable, &acct.GenerationReserved, &acct.MidiAvailable, &acct.MidiReserved, &acct.EditAvailable, &acct.EditReserved, &acct.PlanIDAtPeriod)
	return acct, err
}

func (s *Store) UpdateCreditAccount(ctx context.Context, acct store.CreditAccount) error {
	_, err := s.exec(ctx).Exec(ctx, `
		UPDATE credit_accounts SET
			available=$2, reserved=$3, lifetime_granted=$4, period_start=$5, period_end=$6,
			generation_available=$7, generation_reserved=$8, midi_available=$9, midi_reserved=$10,
			edit_available=$11, edit_reserved=$12,
			plan_id_at_period=NULLIF($13,''), updated_at=now()
		WHERE user_id=$1`,
		acct.UserID, acct.Available, acct.Reserved, acct.LifetimeGranted, acct.PeriodStart, acct.PeriodEnd,
		acct.GenerationAvailable, acct.GenerationReserved, acct.MidiAvailable, acct.MidiReserved,
		acct.EditAvailable, acct.EditReserved, acct.PlanIDAtPeriod)
	return err
}

func (s *Store) GetCreditAccount(ctx context.Context, userID uuid.UUID) (store.CreditAccount, error) {
	var acct store.CreditAccount
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT user_id, available, reserved, lifetime_granted, period_start, period_end,
			generation_available, generation_reserved, midi_available, midi_reserved, edit_available, edit_reserved, COALESCE(plan_id_at_period, '')
		FROM credit_accounts WHERE user_id = $1`, userID).Scan(
		&acct.UserID, &acct.Available, &acct.Reserved, &acct.LifetimeGranted, &acct.PeriodStart, &acct.PeriodEnd,
		&acct.GenerationAvailable, &acct.GenerationReserved, &acct.MidiAvailable, &acct.MidiReserved, &acct.EditAvailable, &acct.EditReserved, &acct.PlanIDAtPeriod)
	if errors.Is(err, pgx.ErrNoRows) {
		return store.CreditAccount{UserID: userID}, nil
	}
	return acct, err
}

func (s *Store) InsertCreditTx(ctx context.Context, tx store.CreditTx) error {
	if tx.ID == uuid.Nil {
		tx.ID = uuid.New()
	}
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO credit_transactions
			(id, user_id, type, amount, available_delta, reserved_delta, idempotency_key, generation_job_id, subscription_id, reason, meter)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
		tx.ID, tx.UserID, tx.Type, tx.Amount, tx.AvailableDelta, tx.ReservedDelta, tx.IdempotencyKey,
		tx.GenerationJobID, tx.SubscriptionID, tx.Reason, nullIfEmpty(tx.Meter))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return store.ErrConflict
		}
	}
	return err
}

func (s *Store) CreditTxByIdempotency(ctx context.Context, key string) (*store.CreditTx, error) {
	var tx store.CreditTx
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT id, user_id, type, amount, available_delta, reserved_delta, idempotency_key, generation_job_id, subscription_id, COALESCE(reason,''), COALESCE(meter,'')
		FROM credit_transactions WHERE idempotency_key = $1`, key).Scan(
		&tx.ID, &tx.UserID, &tx.Type, &tx.Amount, &tx.AvailableDelta, &tx.ReservedDelta, &tx.IdempotencyKey,
		&tx.GenerationJobID, &tx.SubscriptionID, &tx.Reason, &tx.Meter)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &tx, nil
}

func (s *Store) InsertUsage(ctx context.Context, ev store.UsageEvent) error {
	if ev.ID == uuid.Nil {
		ev.ID = uuid.New()
	}
	if len(ev.Metadata) == 0 {
		ev.Metadata = json.RawMessage(`{}`)
	}
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO usage_events (id, user_id, kind, units, generation_job_id, period_end, metadata)
		VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
		ev.ID, ev.UserID, ev.Kind, ev.Units, ev.GenerationJobID, ev.PeriodEnd, []byte(ev.Metadata))
	return err
}

func (s *Store) ListUsage(ctx context.Context, userID uuid.UUID, limit int) ([]store.UsageEvent, error) {
	if limit <= 0 {
		limit = 50
	}
	rows, err := s.exec(ctx).Query(ctx, `
		SELECT id, user_id, kind, units, generation_job_id, period_end, metadata, created_at
		FROM usage_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []store.UsageEvent
	for rows.Next() {
		var ev store.UsageEvent
		var meta []byte
		if err := rows.Scan(&ev.ID, &ev.UserID, &ev.Kind, &ev.Units, &ev.GenerationJobID, &ev.PeriodEnd, &meta, &ev.CreatedAt); err != nil {
			return nil, err
		}
		ev.Metadata = meta
		out = append(out, ev)
	}
	return out, rows.Err()
}

func (s *Store) InsertGeneration(ctx context.Context, job store.GenerationJob) error {
	if job.ID == uuid.Nil {
		job.ID = uuid.New()
	}
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO generation_jobs
			(id, user_id, project_id, kind, status, provider, credit_cost, idempotency_key, request_hash, error_code, started_at, finished_at, meter, operation_type, prompt_excerpt)
		VALUES ($1,$2,$3,$4,$5,$6,$7,NULLIF($8,''),$9,$10,$11,$12,NULLIF($13,''),NULLIF($14,''),NULLIF($15,''))`,
		job.ID, job.UserID, job.ProjectID, job.Kind, job.Status, job.Provider, job.CreditCost,
		job.IdempotencyKey, nullIfEmpty(job.RequestHash), nullIfEmpty(job.ErrorCode), job.StartedAt, job.FinishedAt,
		job.Meter, job.OperationType, nullIfEmpty(job.PromptExcerpt))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return store.ErrConflict
		}
	}
	return err
}

func (s *Store) GetGeneration(ctx context.Context, id uuid.UUID) (store.GenerationJob, error) {
	var job store.GenerationJob
	var idem, req, errCode *string
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT id, user_id, project_id, kind, status, provider, credit_cost,
			idempotency_key, request_hash, error_code, started_at, finished_at, created_at, updated_at,
			COALESCE(meter,''), COALESCE(operation_type,''), COALESCE(prompt_excerpt,'')
		FROM generation_jobs WHERE id = $1`, id).Scan(
		&job.ID, &job.UserID, &job.ProjectID, &job.Kind, &job.Status, &job.Provider, &job.CreditCost,
		&idem, &req, &errCode, &job.StartedAt, &job.FinishedAt, &job.CreatedAt, &job.UpdatedAt,
		&job.Meter, &job.OperationType, &job.PromptExcerpt)
	if errors.Is(err, pgx.ErrNoRows) {
		return store.GenerationJob{}, store.ErrNotFound
	}
	if idem != nil {
		job.IdempotencyKey = *idem
	}
	if req != nil {
		job.RequestHash = *req
	}
	if errCode != nil {
		job.ErrorCode = *errCode
	}
	return job, err
}

func (s *Store) GenerationByIdempotency(ctx context.Context, userID uuid.UUID, key string) (*store.GenerationJob, error) {
	var id uuid.UUID
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT id FROM generation_jobs WHERE user_id = $1 AND idempotency_key = $2`, userID, key).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	job, err := s.GetGeneration(ctx, id)
	if err != nil {
		return nil, err
	}
	return &job, nil
}

func (s *Store) UpdateGeneration(ctx context.Context, job store.GenerationJob) error {
	_, err := s.exec(ctx).Exec(ctx, `
		UPDATE generation_jobs SET status=$2, error_code=NULLIF($3,''), started_at=$4, finished_at=$5, updated_at=now()
		WHERE id=$1`, job.ID, job.Status, job.ErrorCode, job.StartedAt, job.FinishedAt)
	return err
}

func (s *Store) InsertProject(ctx context.Context, p store.Project) error {
	if p.ID == uuid.Nil {
		p.ID = uuid.New()
	}
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO projects (id, owner_id, local_project_id, name, bpm, key, last_opened_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		p.ID, p.OwnerID, p.LocalProjectID, p.Name, p.BPM, nullIfEmpty(p.Key), p.LastOpenedAt)
	return err
}

func (s *Store) GetProject(ctx context.Context, id uuid.UUID) (store.Project, error) {
	var p store.Project
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT id, owner_id, local_project_id, name, bpm, COALESCE(key,''), last_opened_at, created_at, updated_at
		FROM projects WHERE id = $1`, id).Scan(
		&p.ID, &p.OwnerID, &p.LocalProjectID, &p.Name, &p.BPM, &p.Key, &p.LastOpenedAt, &p.CreatedAt, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return store.Project{}, store.ErrNotFound
	}
	return p, err
}

func (s *Store) ProjectByLocalID(ctx context.Context, owner uuid.UUID, localID string) (*store.Project, error) {
	var id uuid.UUID
	err := s.exec(ctx).QueryRow(ctx, `SELECT id FROM projects WHERE owner_id=$1 AND local_project_id=$2`, owner, localID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	p, err := s.GetProject(ctx, id)
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *Store) ListProjects(ctx context.Context, owner uuid.UUID) ([]store.Project, error) {
	rows, err := s.exec(ctx).Query(ctx, `
		SELECT id, owner_id, local_project_id, name, bpm, COALESCE(key,''), last_opened_at, created_at, updated_at
		FROM projects WHERE owner_id = $1 ORDER BY updated_at DESC`, owner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []store.Project
	for rows.Next() {
		var p store.Project
		if err := rows.Scan(&p.ID, &p.OwnerID, &p.LocalProjectID, &p.Name, &p.BPM, &p.Key, &p.LastOpenedAt, &p.CreatedAt, &p.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Store) UpdateProject(ctx context.Context, p store.Project) error {
	_, err := s.exec(ctx).Exec(ctx, `
		UPDATE projects SET name=$2, bpm=$3, key=NULLIF($4,''), last_opened_at=$5, updated_at=now() WHERE id=$1`,
		p.ID, p.Name, p.BPM, p.Key, p.LastOpenedAt)
	return err
}

func (s *Store) DeleteProject(ctx context.Context, id uuid.UUID) error {
	tag, err := s.exec(ctx).Exec(ctx, `DELETE FROM projects WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return store.ErrNotFound
	}
	return nil
}

func (s *Store) SyncUsagePeriod(ctx context.Context, userID uuid.UUID, planID domain.PlanID, periodStart, periodEnd time.Time, subscriptionID *uuid.UUID, now time.Time) (store.CreditAccount, error) {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	var acct store.CreditAccount
	err := s.exec(ctx).QueryRow(ctx, `
		SELECT user_id, available, reserved, lifetime_granted, period_start, period_end,
			generation_available, generation_reserved, midi_available, midi_reserved, edit_available, edit_reserved, COALESCE(plan_id_at_period, '')
		FROM sync_ai_usage_period($1,$2,$3,$4,$5,$6)`,
		userID, string(planID), periodStart, periodEnd, subscriptionID, now,
	).Scan(
		&acct.UserID, &acct.Available, &acct.Reserved, &acct.LifetimeGranted, &acct.PeriodStart, &acct.PeriodEnd,
		&acct.GenerationAvailable, &acct.GenerationReserved, &acct.MidiAvailable, &acct.MidiReserved, &acct.EditAvailable, &acct.EditReserved, &acct.PlanIDAtPeriod,
	)
	return acct, err
}

func (s *Store) InsertProductEvent(ctx context.Context, ev store.ProductEvent) error {
	if ev.ID == uuid.Nil {
		ev.ID = uuid.New()
	}
	if len(ev.Metadata) == 0 {
		ev.Metadata = json.RawMessage(`{}`)
	}
	if ev.UserID != uuid.Nil {
		if err := s.EnsureUser(ctx, ev.UserID); err != nil {
			return err
		}
	}
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO product_events (id, user_id, session_id, project_id, event_name, metadata)
		VALUES ($1, $2, NULLIF($3,''), $4, $5, $6::jsonb)`,
		ev.ID, nullUUID(ev.UserID), ev.SessionID, ev.ProjectID, ev.EventName, []byte(ev.Metadata))
	return err
}

func (s *Store) TouchPresence(ctx context.Context, userID uuid.UUID, sessionID, activity string) error {
	if err := s.EnsureUser(ctx, userID); err != nil {
		return err
	}
	if activity == "" {
		activity = "idle"
	}
	_, err := s.exec(ctx).Exec(ctx, `
		INSERT INTO user_presence (user_id, session_id, last_seen_at, activity)
		VALUES ($1, NULLIF($2,''), now(), $3)
		ON CONFLICT (user_id) DO UPDATE
		SET session_id = EXCLUDED.session_id,
		    last_seen_at = now(),
		    activity = EXCLUDED.activity`,
		userID, sessionID, activity)
	return err
}

func nullUUID(id uuid.UUID) any {
	if id == uuid.Nil {
		return nil
	}
	return id
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}
