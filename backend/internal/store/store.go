package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/domain"
)

var (
	ErrNotFound          = errors.New("not found")
	ErrConflict          = errors.New("conflict")
	ErrInsufficient      = errors.New("insufficient credits")
	ErrInvalidTransition = errors.New("invalid state transition")
	ErrForbidden         = errors.New("forbidden")
)

type SubscriptionRow struct {
	ID                  uuid.UUID
	UserID              uuid.UUID
	DodoSubscriptionID  string
	DodoProductID       string
	PlanID              domain.PlanID
	DodoStatus          string
	CancelAtNextBilling bool
	CurrentPeriodStart  *time.Time
	CurrentPeriodEnd    *time.Time
	IsEntitling         bool
}

type CreditAccount struct {
	UserID              uuid.UUID
	Available           int64
	Reserved            int64
	LifetimeGranted     int64
	PeriodStart         *time.Time
	PeriodEnd           *time.Time
	GenerationAvailable int64
	GenerationReserved  int64
	MidiAvailable       int64
	MidiReserved        int64
	EditAvailable       int64
	EditReserved        int64
	PlanIDAtPeriod      string
}

type CreditTx struct {
	ID              uuid.UUID
	UserID          uuid.UUID
	Type            string
	Amount          int64
	AvailableDelta  int64
	ReservedDelta   int64
	IdempotencyKey  string
	GenerationJobID *uuid.UUID
	SubscriptionID  *uuid.UUID
	Reason          string
	Meter           string
}

type UsageEvent struct {
	ID              uuid.UUID       `json:"id"`
	UserID          uuid.UUID       `json:"userId"`
	Kind            string          `json:"kind"`
	Units           int             `json:"units"`
	GenerationJobID *uuid.UUID      `json:"generationJobId,omitempty"`
	PeriodEnd       *time.Time      `json:"periodEnd,omitempty"`
	Metadata        json.RawMessage `json:"metadata,omitempty"`
	CreatedAt       time.Time       `json:"createdAt"`
}

type GenerationJob struct {
	ID             uuid.UUID
	UserID         uuid.UUID
	ProjectID      *uuid.UUID
	Kind           string
	Status         string
	Provider       string
	CreditCost     int
	IdempotencyKey string
	RequestHash    string
	ErrorCode      string
	Meter          string
	OperationType  string
	PromptExcerpt  string
	StartedAt      *time.Time
	FinishedAt     *time.Time
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

type ProductEvent struct {
	ID         uuid.UUID
	UserID     uuid.UUID
	SessionID  string
	ProjectID  *uuid.UUID
	EventName  string
	Metadata   json.RawMessage
	OccurredAt time.Time
}

type Project struct {
	ID             uuid.UUID
	OwnerID        uuid.UUID
	LocalProjectID string
	Name           string
	BPM            *int
	Key            string
	LastOpenedAt   *time.Time
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

type Store interface {
	WithTx(ctx context.Context, fn func(ctx context.Context) error) error

	GetPlan(ctx context.Context, id domain.PlanID) (domain.Plan, error)

	UpsertCustomer(ctx context.Context, userID uuid.UUID, dodoCustomerID string) error
	CustomerIDByUser(ctx context.Context, userID uuid.UUID) (string, bool, error)
	UserByDodoCustomer(ctx context.Context, dodoCustomerID string) (uuid.UUID, bool, error)

	UpsertSubscription(ctx context.Context, row SubscriptionRow) (uuid.UUID, error)
	ClearEntitling(ctx context.Context, userID uuid.UUID, except uuid.UUID) error
	SetEntitling(ctx context.Context, subscriptionID uuid.UUID, entitling bool) error
	EntitlingSubscription(ctx context.Context, userID uuid.UUID) (*SubscriptionRow, error)
	UpsertUserEntitlement(ctx context.Context, userID uuid.UUID, subID *uuid.UUID, ent domain.Entitlement) error

	InsertBillingEvent(ctx context.Context, webhookID, eventType string, payload []byte) (inserted bool, err error)

	EnsureUser(ctx context.Context, userID uuid.UUID) error
	EnsureCreditAccount(ctx context.Context, userID uuid.UUID) error
	LockCreditAccount(ctx context.Context, userID uuid.UUID) (CreditAccount, error)
	UpdateCreditAccount(ctx context.Context, acct CreditAccount) error
	GetCreditAccount(ctx context.Context, userID uuid.UUID) (CreditAccount, error)
	InsertCreditTx(ctx context.Context, tx CreditTx) error
	CreditTxByIdempotency(ctx context.Context, key string) (*CreditTx, error)

	InsertUsage(ctx context.Context, ev UsageEvent) error
	ListUsage(ctx context.Context, userID uuid.UUID, limit int) ([]UsageEvent, error)

	InsertGeneration(ctx context.Context, job GenerationJob) error
	GetGeneration(ctx context.Context, id uuid.UUID) (GenerationJob, error)
	GenerationByIdempotency(ctx context.Context, userID uuid.UUID, key string) (*GenerationJob, error)
	UpdateGeneration(ctx context.Context, job GenerationJob) error

	InsertProject(ctx context.Context, p Project) error
	GetProject(ctx context.Context, id uuid.UUID) (Project, error)
	ProjectByLocalID(ctx context.Context, owner uuid.UUID, localID string) (*Project, error)
	ListProjects(ctx context.Context, owner uuid.UUID) ([]Project, error)
	UpdateProject(ctx context.Context, p Project) error
	DeleteProject(ctx context.Context, id uuid.UUID) error

	InsertProductEvent(ctx context.Context, ev ProductEvent) error
	TouchPresence(ctx context.Context, userID uuid.UUID, sessionID, activity string) error
}

// PeriodSyncer is implemented by the Postgres store and calls sync_ai_usage_period.
type PeriodSyncer interface {
	SyncUsagePeriod(ctx context.Context, userID uuid.UUID, planID domain.PlanID, periodStart, periodEnd time.Time, subscriptionID *uuid.UUID, now time.Time) (CreditAccount, error)
}
