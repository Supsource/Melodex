package generations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/analytics"
	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/store"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

const (
	StatusPending   = "pending"
	StatusReserved  = "reserved"
	StatusRunning   = "running"
	StatusCompleted = "completed"
	StatusFailed    = "failed"
)

type Provider interface {
	Generate(ctx context.Context, job store.GenerationJob) error
}

type RemoteResult struct {
	Document json.RawMessage `json:"document,omitempty"`
}

type Service struct {
	db      store.Store
	usage   *usage.Service
	billing *billing.Service
	remote  Provider
	now     func() time.Time
}

func New(db store.Store, usageSvc *usage.Service, billingSvc *billing.Service, remote Provider) *Service {
	return &Service{db: db, usage: usageSvc, billing: billingSvc, remote: remote, now: time.Now}
}

// ErrOperationRequired is returned when a reservation names neither an executed operation nor a
// generation mode. Billing never falls back to reading the user's prompt.
var ErrOperationRequired = errors.New("generation requires an explicit operation or mode")

type CreateInput struct {
	UserID         uuid.UUID
	Kind           string
	Provider       string
	RequestHash    string
	ProjectID      *uuid.UUID
	IdempotencyKey string
	Prompt         string
	GenerationMode string
	// Operation is the operation that actually ran (set by the desktop agent from executed tools).
	// Authoritative when valid; the prompt is never inspected.
	Operation string
}

type CreateResult struct {
	Job      store.GenerationJob
	Document json.RawMessage `json:"document,omitempty"`
}

func (s *Service) Create(ctx context.Context, in CreateInput) (CreateResult, error) {
	if in.Provider == "" {
		in.Provider = "local"
	}
	if in.Provider != "local" && in.Provider != "lyria" && in.Provider != "remote" {
		return CreateResult{}, fmt.Errorf("invalid provider")
	}

	if in.IdempotencyKey != "" {
		existing, err := s.db.GenerationByIdempotency(ctx, in.UserID, in.IdempotencyKey)
		if err != nil {
			return CreateResult{}, err
		}
		if existing != nil {
			return CreateResult{Job: *existing}, nil
		}
	}

	ent, err := s.billing.EffectiveEntitlement(ctx, in.UserID)
	if err != nil {
		return CreateResult{}, err
	}

	classified, ok := usage.FromOperation(in.Operation)
	if !ok {
		classified, ok = usage.FromMode(in.GenerationMode)
	}
	if !ok {
		return CreateResult{}, ErrOperationRequired
	}
	meter := classified.Meter
	op := classified.Operation
	if in.Kind == "" {
		in.Kind = string(op)
	}

	job := store.GenerationJob{
		ID:             uuid.New(),
		UserID:         in.UserID,
		ProjectID:      in.ProjectID,
		Kind:           string(op),
		Status:         StatusReserved,
		Provider:       in.Provider,
		CreditCost:     1,
		IdempotencyKey: in.IdempotencyKey,
		RequestHash:    in.RequestHash,
		Meter:          string(meter),
		OperationType:  string(op),
		PromptExcerpt:  analytics.Excerpt(in.Prompt),
	}

	err = s.db.WithTx(ctx, func(ctx context.Context) error {
		if err := s.db.EnsureUser(ctx, in.UserID); err != nil {
			return err
		}
		if err := s.db.EnsureCreditAccount(ctx, in.UserID); err != nil {
			return err
		}
		_ = ent
		if err := s.db.InsertGeneration(ctx, job); err != nil {
			if errors.Is(err, store.ErrConflict) && in.IdempotencyKey != "" {
				return err
			}
			return err
		}
		return s.usage.Reserve(ctx, in.UserID, job.ID, meter, "reserve:"+job.ID.String())
	})
	if err != nil {
		if in.IdempotencyKey != "" {
			if existing, e2 := s.db.GenerationByIdempotency(ctx, in.UserID, in.IdempotencyKey); e2 == nil && existing != nil {
				return CreateResult{Job: *existing}, nil
			}
		}
		return CreateResult{}, err
	}

	if in.Provider == "remote" {
		return s.runRemote(ctx, job)
	}
	created, err := s.db.GetGeneration(ctx, job.ID)
	if err != nil {
		return CreateResult{Job: job}, nil
	}
	return CreateResult{Job: created}, nil
}

func (s *Service) runRemote(ctx context.Context, job store.GenerationJob) (CreateResult, error) {
	now := s.now().UTC()
	job.Status = StatusRunning
	job.StartedAt = &now
	if err := s.db.UpdateGeneration(ctx, job); err != nil {
		return CreateResult{}, err
	}
	if s.remote == nil {
		_ = s.Fail(ctx, job.UserID, job.ID, "provider_unconfigured")
		failed, _ := s.db.GetGeneration(ctx, job.ID)
		return CreateResult{Job: failed}, fmt.Errorf("remote generation is not configured")
	}
	if err := s.remote.Generate(ctx, job); err != nil {
		_ = s.Fail(ctx, job.UserID, job.ID, "provider_failed")
		failed, _ := s.db.GetGeneration(ctx, job.ID)
		return CreateResult{Job: failed}, err
	}
	if err := s.Complete(ctx, job.UserID, job.ID); err != nil {
		return CreateResult{}, err
	}
	done, err := s.db.GetGeneration(ctx, job.ID)
	return CreateResult{Job: done}, err
}

func (s *Service) Get(ctx context.Context, userID, id uuid.UUID) (store.GenerationJob, error) {
	job, err := s.db.GetGeneration(ctx, id)
	if err != nil {
		return store.GenerationJob{}, err
	}
	if job.UserID != userID {
		return store.GenerationJob{}, store.ErrForbidden
	}
	return job, nil
}

func jobMeter(job store.GenerationJob) usage.Meter {
	switch usage.Meter(job.Meter) {
	case usage.MeterEdit:
		return usage.MeterEdit
	case usage.MeterMidi:
		return usage.MeterMidi
	default:
		return usage.MeterSong
	}
}

func (s *Service) Complete(ctx context.Context, userID, id uuid.UUID) error {
	return s.db.WithTx(ctx, func(ctx context.Context) error {
		job, err := s.db.GetGeneration(ctx, id)
		if err != nil {
			return err
		}
		if job.UserID != userID {
			return store.ErrForbidden
		}
		if job.Status == StatusCompleted {
			return nil
		}
		if job.Status != StatusReserved && job.Status != StatusRunning {
			return store.ErrInvalidTransition
		}
		now := s.now().UTC()
		job.Status = StatusCompleted
		job.FinishedAt = &now
		if err := s.db.UpdateGeneration(ctx, job); err != nil {
			return err
		}
		meter := jobMeter(job)
		if err := s.usage.Commit(ctx, userID, job.ID, meter, "commit:"+job.ID.String()); err != nil {
			return err
		}
		kind := string(meter)
		return s.db.InsertUsage(ctx, store.UsageEvent{
			UserID:          userID,
			Kind:            kind,
			Units:           1,
			GenerationJobID: &job.ID,
			Metadata:        json.RawMessage(`{"status":"completed"}`),
		})
	})
}

func (s *Service) Fail(ctx context.Context, userID, id uuid.UUID, errorCode string) error {
	return s.db.WithTx(ctx, func(ctx context.Context) error {
		job, err := s.db.GetGeneration(ctx, id)
		if err != nil {
			return err
		}
		if job.UserID != userID {
			return store.ErrForbidden
		}
		if job.Status == StatusFailed {
			return nil
		}
		if job.Status == StatusCompleted {
			return store.ErrInvalidTransition
		}
		if job.Status != StatusReserved && job.Status != StatusRunning && job.Status != StatusPending {
			return store.ErrInvalidTransition
		}
		now := s.now().UTC()
		job.Status = StatusFailed
		job.ErrorCode = errorCode
		job.FinishedAt = &now
		if err := s.db.UpdateGeneration(ctx, job); err != nil {
			return err
		}
		meter := jobMeter(job)
		return s.usage.Release(ctx, userID, job.ID, meter, "release:"+job.ID.String())
	})
}
