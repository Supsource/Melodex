package credits

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/store"
)

const UnitCost int64 = 1

type Service struct {
	db store.Store
}

func New(db store.Store) *Service {
	return &Service{db: db}
}

type Balance struct {
	Available int64 `json:"available"`
	Reserved  int64 `json:"reserved"`
}

func (s *Service) Balance(ctx context.Context, userID uuid.UUID) (Balance, error) {
	if err := s.db.EnsureCreditAccount(ctx, userID); err != nil {
		return Balance{}, err
	}
	acct, err := s.db.GetCreditAccount(ctx, userID)
	if err != nil {
		return Balance{}, err
	}
	return Balance{Available: acct.Available, Reserved: acct.Reserved}, nil
}

func (s *Service) Reserve(ctx context.Context, userID, jobID uuid.UUID, idempotencyKey string) error {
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
	if acct.Available < UnitCost {
		return store.ErrInsufficient
	}
	acct.Available -= UnitCost
	acct.Reserved += UnitCost
	if err := s.db.UpdateCreditAccount(ctx, acct); err != nil {
		return err
	}
	jid := jobID
	return s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:          userID,
		Type:            "reserve",
		Amount:          UnitCost,
		AvailableDelta:  -UnitCost,
		ReservedDelta:   UnitCost,
		IdempotencyKey:  idempotencyKey,
		GenerationJobID: &jid,
		Reason:          "reserve generation",
	})
}

func (s *Service) Commit(ctx context.Context, userID, jobID uuid.UUID, idempotencyKey string) error {
	return s.applyReleaseOrCommit(ctx, userID, jobID, idempotencyKey, "commit")
}

func (s *Service) Release(ctx context.Context, userID, jobID uuid.UUID, idempotencyKey string) error {
	return s.applyReleaseOrCommit(ctx, userID, jobID, idempotencyKey, "release")
}

func (s *Service) applyReleaseOrCommit(ctx context.Context, userID, jobID uuid.UUID, idempotencyKey, typ string) error {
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
	if acct.Reserved < UnitCost {
		return fmt.Errorf("no reserved credit to %s: %w", typ, store.ErrInvalidTransition)
	}
	acct.Reserved -= UnitCost
	var availDelta int64
	if typ == "release" {
		acct.Available += UnitCost
		availDelta = UnitCost
	}
	if err := s.db.UpdateCreditAccount(ctx, acct); err != nil {
		return err
	}
	jid := jobID
	return s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:          userID,
		Type:            typ,
		Amount:          UnitCost,
		AvailableDelta:  availDelta,
		ReservedDelta:   -UnitCost,
		IdempotencyKey:  idempotencyKey,
		GenerationJobID: &jid,
		Reason:          typ + " generation",
	})
}

func (s *Service) GrantPeriod(ctx context.Context, userID uuid.UUID, subscriptionID uuid.UUID, amount int64, idempotencyKey string) error {
	if amount <= 0 {
		return nil
	}
	return s.db.WithTx(ctx, func(ctx context.Context) error {
		return s.ApplyGrant(ctx, userID, subscriptionID, amount, idempotencyKey)
	})
}

// ApplyGrant grants credits. Caller must already be inside a store transaction when used from billing persist.
func (s *Service) ApplyGrant(ctx context.Context, userID uuid.UUID, subscriptionID uuid.UUID, amount int64, idempotencyKey string) error {
	if amount <= 0 {
		return nil
	}
	existing, err := s.db.CreditTxByIdempotency(ctx, idempotencyKey)
	if err != nil {
		return err
	}
	if existing != nil {
		return nil
	}
	if err := s.db.EnsureCreditAccount(ctx, userID); err != nil {
		return err
	}
	acct, err := s.db.LockCreditAccount(ctx, userID)
	if err != nil {
		return err
	}
	acct.Available += amount
	acct.LifetimeGranted += amount
	if err := s.db.UpdateCreditAccount(ctx, acct); err != nil {
		return err
	}
	sid := subscriptionID
	return s.db.InsertCreditTx(ctx, store.CreditTx{
		UserID:         userID,
		Type:           "grant_period",
		Amount:         amount,
		AvailableDelta: amount,
		ReservedDelta:  0,
		IdempotencyKey: idempotencyKey,
		SubscriptionID: &sid,
		Reason:         "subscription period grant",
	})
}

func IsInsufficient(err error) bool {
	return errors.Is(err, store.ErrInsufficient)
}
