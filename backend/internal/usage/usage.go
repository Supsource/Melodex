package usage

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/store"
)

const UnitCost int64 = 1

type Service struct {
	db  store.Store
	now func() time.Time
}

func New(db store.Store) *Service {
	return &Service{db: db, now: time.Now}
}

type Balance struct {
	GenerationAvailable int64   `json:"generationAvailable"`
	GenerationReserved  int64   `json:"generationReserved"`
	MidiAvailable       int64   `json:"midiAvailable"`
	MidiReserved        int64   `json:"midiReserved"`
	EditAvailable       int64   `json:"editAvailable"`
	EditReserved        int64   `json:"editReserved"`
	PeriodStart         *string `json:"periodStart,omitempty"`
	PeriodEnd           *string `json:"periodEnd,omitempty"`
}

type MeterError struct {
	Meter     Meter
	Limit     int
	Available int64
	Reserved  int64
	PlanID    domain.PlanID
	Err       error
}

func (e MeterError) Error() string {
	if e.Err == nil {
		return string(e.Meter)
	}
	return fmt.Sprintf("%s: %v", e.Meter, e.Err)
}

func (e MeterError) Unwrap() error { return e.Err }

func IsInsufficient(err error) bool {
	return errors.Is(err, store.ErrInsufficient)
}

func MeterOf(err error) (Meter, bool) {
	var me MeterError
	if errors.As(err, &me) {
		return me.Meter, true
	}
	return "", false
}

func rfc3339(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := t.UTC().Format(time.RFC3339)
	return &s
}

func (s *Service) Balance(ctx context.Context, userID uuid.UUID) (Balance, error) {
	if err := s.db.EnsureCreditAccount(ctx, userID); err != nil {
		return Balance{}, err
	}
	acct, err := s.db.GetCreditAccount(ctx, userID)
	if err != nil {
		return Balance{}, err
	}
	return Balance{
		GenerationAvailable: acct.GenerationAvailable,
		GenerationReserved:  acct.GenerationReserved,
		MidiAvailable:       acct.MidiAvailable,
		MidiReserved:        acct.MidiReserved,
		EditAvailable:       acct.EditAvailable,
		EditReserved:        acct.EditReserved,
		PeriodStart:         rfc3339(acct.PeriodStart),
		PeriodEnd:           rfc3339(acct.PeriodEnd),
	}, nil
}

func (s *Service) SyncPeriod(ctx context.Context, in PeriodInput) error {
	if in.PlanID == "" {
		in.PlanID = domain.PlanFree
	}
	if in.Now.IsZero() {
		in.Now = s.now().UTC()
	}
	if syncer, ok := s.db.(store.PeriodSyncer); ok {
		_, err := syncer.SyncUsagePeriod(ctx, in.UserID, in.PlanID, in.PeriodStart, in.PeriodEnd, in.SubscriptionID, in.Now)
		return err
	}
	return s.syncInApp(ctx, in)
}

func (s *Service) EnsureCurrentPeriod(ctx context.Context, userID uuid.UUID, ent domain.Entitlement, subscriptionID *uuid.UUID) error {
	now := s.now().UTC()
	in := PeriodInputFromEntitlement(userID, ent, subscriptionID, now)
	if err := s.db.EnsureUser(ctx, userID); err != nil {
		return err
	}
	if err := s.db.EnsureCreditAccount(ctx, userID); err != nil {
		return err
	}
	return s.SyncPeriod(ctx, in)
}

func (s *Service) Transact(ctx context.Context, fn func(ctx context.Context) error) error {
	return s.db.WithTx(ctx, fn)
}

func (s *Service) Reserve(ctx context.Context, userID, jobID uuid.UUID, meter Meter, idempotencyKey string) error {
	existing, err := s.db.CreditTxByIdempotency(ctx, idempotencyKey)
	if err != nil {
		return err
	}
	if existing != nil {
		return nil
	}
	acct, err := s.db.LockCreditAccount(ctx, userID)
	if err != nil {
		return err
	}
		avail, reserved := meterFields(acct, meter)
		if avail < UnitCost {
			planID := domain.CanonicalPlanID(domain.PlanID(acct.PlanIDAtPeriod))
			if planID == "" {
				planID = domain.PlanFree
			}
			return MeterError{
				Meter:     meter,
				Limit:     limitFor(string(planID), meter),
				Available: avail,
				Reserved:  reserved,
				PlanID:    planID,
				Err:       store.ErrInsufficient,
			}
		}
	acct = applyMeterDelta(acct, meter, -UnitCost, UnitCost)
	if err := s.db.UpdateCreditAccount(ctx, acct); err != nil {
		return err
	}
	return s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:          userID,
		Type:            "reserve",
		Amount:          UnitCost,
		AvailableDelta:  -UnitCost,
		ReservedDelta:   UnitCost,
		IdempotencyKey:  idempotencyKey,
		GenerationJobID: jobPtr(jobID),
		Reason:          "reserve " + string(meter),
		Meter:           string(meter),
	})
}

func (s *Service) Commit(ctx context.Context, userID, jobID uuid.UUID, meter Meter, idempotencyKey string) error {
	return s.applyReleaseOrCommit(ctx, userID, jobID, meter, idempotencyKey, "commit")
}

func (s *Service) Release(ctx context.Context, userID, jobID uuid.UUID, meter Meter, idempotencyKey string) error {
	return s.applyReleaseOrCommit(ctx, userID, jobID, meter, idempotencyKey, "release")
}

func (s *Service) applyReleaseOrCommit(ctx context.Context, userID, jobID uuid.UUID, meter Meter, idempotencyKey, typ string) error {
	existing, err := s.db.CreditTxByIdempotency(ctx, idempotencyKey)
	if err != nil {
		return err
	}
	if existing != nil {
		return nil
	}
	acct, err := s.db.LockCreditAccount(ctx, userID)
	if err != nil {
		return err
	}
	_, reserved := meterFields(acct, meter)
	if reserved < UnitCost {
		return fmt.Errorf("no reserved %s to %s: %w", meter, typ, store.ErrInvalidTransition)
	}
	availDelta := int64(0)
	resDelta := -UnitCost
	if typ == "release" {
		availDelta = UnitCost
	}
	acct = applyMeterDelta(acct, meter, availDelta, resDelta)
	if err := s.db.UpdateCreditAccount(ctx, acct); err != nil {
		return err
	}
	return s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:          userID,
		Type:            typ,
		Amount:          UnitCost,
		AvailableDelta:  availDelta,
		ReservedDelta:   resDelta,
		IdempotencyKey:  idempotencyKey,
		GenerationJobID: jobPtr(jobID),
		Reason:          typ + " " + string(meter),
		Meter:           string(meter),
	})
}

func jobPtr(id uuid.UUID) *uuid.UUID {
	if id == uuid.Nil {
		return nil
	}
	jid := id
	return &jid
}

func (s *Service) syncInApp(ctx context.Context, in PeriodInput) error {
	plan, err := s.db.GetPlan(ctx, in.PlanID)
	if err != nil {
		return err
	}
	base := PeriodIdempotencyKey(in.UserID, in.PlanID, in.SubscriptionID, in.PeriodStart, in.PeriodEnd)
	if err := s.db.EnsureCreditAccount(ctx, in.UserID); err != nil {
		return err
	}
	acct, err := s.db.LockCreditAccount(ctx, in.UserID)
	if err != nil {
		return err
	}
	existing, err := s.db.CreditTxByIdempotency(ctx, base)
	if err != nil {
		return err
	}
	if existing != nil {
		return s.backfillMidiGrant(ctx, in, acct, plan, base)
	}
	if acct.GenerationAvailable > 0 {
		_ = s.db.InsertCreditTx(ctx, store.CreditTx{
			UserID:         in.UserID,
			Type:           "expire_period",
			Amount:         acct.GenerationAvailable,
			AvailableDelta: -acct.GenerationAvailable,
			IdempotencyKey: base + ":expire",
			SubscriptionID: in.SubscriptionID,
			Reason:         "expire previous generation period",
			Meter:          string(MeterGeneration),
		})
	}
	if acct.GenerationReserved > 0 {
		_ = s.db.InsertCreditTx(ctx, store.CreditTx{
			UserID:         in.UserID,
			Type:           "expire_period",
			Amount:         acct.GenerationReserved,
			ReservedDelta:  -acct.GenerationReserved,
			IdempotencyKey: base + ":expire_reserved",
			SubscriptionID: in.SubscriptionID,
			Reason:         "expire previous generation reservations",
			Meter:          string(MeterGeneration),
		})
	}
	if acct.EditAvailable > 0 {
		_ = s.db.InsertCreditTx(ctx, store.CreditTx{
			UserID:         in.UserID,
			Type:           "expire_period",
			Amount:         acct.EditAvailable,
			AvailableDelta: -acct.EditAvailable,
			IdempotencyKey: EditGrantKey(base) + ":expire",
			SubscriptionID: in.SubscriptionID,
			Reason:         "expire previous edit period",
			Meter:          string(MeterEdit),
		})
	}
	if acct.EditReserved > 0 {
		_ = s.db.InsertCreditTx(ctx, store.CreditTx{
			UserID:         in.UserID,
			Type:           "expire_period",
			Amount:         acct.EditReserved,
			ReservedDelta:  -acct.EditReserved,
			IdempotencyKey: EditGrantKey(base) + ":expire_reserved",
			SubscriptionID: in.SubscriptionID,
			Reason:         "expire previous edit reservations",
			Meter:          string(MeterEdit),
		})
	}
	if acct.MidiAvailable > 0 {
		_ = s.db.InsertCreditTx(ctx, store.CreditTx{
			UserID:         in.UserID,
			Type:           "expire_period",
			Amount:         acct.MidiAvailable,
			AvailableDelta: -acct.MidiAvailable,
			IdempotencyKey: MidiGrantKey(base) + ":expire",
			SubscriptionID: in.SubscriptionID,
			Reason:         "expire previous midi period",
			Meter:          string(MeterMidi),
		})
	}
	if acct.MidiReserved > 0 {
		_ = s.db.InsertCreditTx(ctx, store.CreditTx{
			UserID:         in.UserID,
			Type:           "expire_period",
			Amount:         acct.MidiReserved,
			ReservedDelta:  -acct.MidiReserved,
			IdempotencyKey: MidiGrantKey(base) + ":expire_reserved",
			SubscriptionID: in.SubscriptionID,
			Reason:         "expire previous midi reservations",
			Meter:          string(MeterMidi),
		})
	}
	genLimit, midiLimit, editLimit := planLimits(in.PlanID, plan)
	acct.GenerationAvailable = genLimit
	acct.GenerationReserved = 0
	acct.MidiAvailable = midiLimit
	acct.MidiReserved = 0
	acct.EditAvailable = editLimit
	acct.EditReserved = 0
	acct.Available = genLimit
	acct.Reserved = 0
	acct.LifetimeGranted += genLimit + midiLimit + editLimit
	ps, pe := in.PeriodStart.UTC(), in.PeriodEnd.UTC()
	acct.PeriodStart = &ps
	acct.PeriodEnd = &pe
	acct.PlanIDAtPeriod = string(in.PlanID)
	if err := s.db.UpdateCreditAccount(ctx, acct); err != nil {
		return err
	}
	if err := s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:         in.UserID,
		Type:           "grant_period",
		Amount:         genLimit,
		AvailableDelta: genLimit,
		IdempotencyKey: base,
		SubscriptionID: in.SubscriptionID,
		Reason:         "usage period grant",
		Meter:          string(MeterGeneration),
	}); err != nil && !errors.Is(err, store.ErrConflict) {
		return err
	}
	if err := s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:         in.UserID,
		Type:           "grant_period",
		Amount:         editLimit,
		AvailableDelta: editLimit,
		IdempotencyKey: EditGrantKey(base),
		SubscriptionID: in.SubscriptionID,
		Reason:         "usage period grant",
		Meter:          string(MeterEdit),
	}); err != nil && !errors.Is(err, store.ErrConflict) {
		return err
	}
	if err := s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:         in.UserID,
		Type:           "grant_period",
		Amount:         midiLimit,
		AvailableDelta: midiLimit,
		IdempotencyKey: MidiGrantKey(base),
		SubscriptionID: in.SubscriptionID,
		Reason:         "usage period grant",
		Meter:          string(MeterMidi),
	}); err != nil && !errors.Is(err, store.ErrConflict) {
		return err
	}
	return nil
}

func planLimits(planID domain.PlanID, plan domain.Plan) (gen, midi, edit int64) {
	gen = int64(plan.MonthlyGenerations)
	midi = int64(plan.MonthlyMidi)
	edit = int64(plan.MonthlyEdits)
	lim, ok := domain.Catalog[domain.CanonicalPlanID(planID)]
	if !ok {
		return gen, midi, edit
	}
	if gen == 0 {
		gen = int64(lim.Generations)
	}
	if midi == 0 {
		midi = int64(lim.MidiGenerations)
	}
	if edit == 0 {
		edit = int64(lim.Edits)
	}
	return gen, midi, edit
}

func (s *Service) backfillMidiGrant(ctx context.Context, in PeriodInput, acct store.CreditAccount, plan domain.Plan, base string) error {
	existing, err := s.db.CreditTxByIdempotency(ctx, MidiGrantKey(base))
	if err != nil {
		return err
	}
	if existing != nil {
		return nil
	}
	_, midiLimit, _ := planLimits(in.PlanID, plan)
	acct.MidiAvailable = midiLimit
	acct.MidiReserved = 0
	if err := s.db.UpdateCreditAccount(ctx, acct); err != nil {
		return err
	}
	if err := s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:         in.UserID,
		Type:           "grant_period",
		Amount:         midiLimit,
		AvailableDelta: midiLimit,
		IdempotencyKey: MidiGrantKey(base),
		SubscriptionID: in.SubscriptionID,
		Reason:         "usage period grant",
		Meter:          string(MeterMidi),
	}); err != nil && !errors.Is(err, store.ErrConflict) {
		return err
	}
	return nil
}

func meterFields(acct store.CreditAccount, meter Meter) (available, reserved int64) {
	switch meter {
	case MeterEdit:
		return acct.EditAvailable, acct.EditReserved
	case MeterMidi:
		return acct.MidiAvailable, acct.MidiReserved
	default:
		return acct.GenerationAvailable, acct.GenerationReserved
	}
}

func applyMeterDelta(acct store.CreditAccount, meter Meter, availDelta, reservedDelta int64) store.CreditAccount {
	switch meter {
	case MeterEdit:
		acct.EditAvailable += availDelta
		acct.EditReserved += reservedDelta
	case MeterMidi:
		acct.MidiAvailable += availDelta
		acct.MidiReserved += reservedDelta
	default:
		acct.GenerationAvailable += availDelta
		acct.GenerationReserved += reservedDelta
		acct.Available = acct.GenerationAvailable
		acct.Reserved = acct.GenerationReserved
	}
	return acct
}

func FillEntitlement(ent domain.Entitlement, plan domain.Plan, acct store.CreditAccount) domain.Entitlement {
	gen, midi, edit := planLimits(ent.PlanID, plan)
	ent.GenerationLimit = int(gen)
	ent.MidiGenerationLimit = int(midi)
	ent.EditLimit = int(edit)
	ent.MaxTracks = plan.MaxTracks
	if ent.MaxTracks == nil {
		if lim, ok := domain.Catalog[domain.CanonicalPlanID(ent.PlanID)]; ok {
			ent.MaxTracks = lim.MaxTracks
		}
	}
	ent.GenerationsRemaining = acct.GenerationAvailable
	ent.GenerationsReserved = acct.GenerationReserved
	ent.MidiGenerationsRemaining = acct.MidiAvailable
	ent.MidiGenerationsReserved = acct.MidiReserved
	ent.EditsRemaining = acct.EditAvailable
	ent.EditsReserved = acct.EditReserved
	usedGen := int64(ent.GenerationLimit) - acct.GenerationAvailable - acct.GenerationReserved
	if usedGen < 0 {
		usedGen = 0
	}
	usedMidi := int64(ent.MidiGenerationLimit) - acct.MidiAvailable - acct.MidiReserved
	if usedMidi < 0 {
		usedMidi = 0
	}
	usedEdit := int64(ent.EditLimit) - acct.EditAvailable - acct.EditReserved
	if usedEdit < 0 {
		usedEdit = 0
	}
	ent.GenerationsUsed = usedGen
	ent.MidiGenerationsUsed = usedMidi
	ent.EditsUsed = usedEdit
	if acct.PeriodEnd != nil {
		ent.CurrentPeriodEnd = acct.PeriodEnd
	}
	if acct.PeriodStart != nil {
		ent.CurrentPeriodStart = acct.PeriodStart
	}
	ent.CreditsAvailable = acct.GenerationAvailable + acct.MidiAvailable + acct.EditAvailable
	ent.CreditsReserved = acct.GenerationReserved + acct.MidiReserved + acct.EditReserved
	ent.MonthlyCredits = ent.GenerationLimit
	return ent
}
