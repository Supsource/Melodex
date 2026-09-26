package memory

import (
	"context"
	"encoding/json"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/store"
)

type ctxKey struct{}

type Store struct {
	mu sync.Mutex

	plans         map[domain.PlanID]domain.Plan
	customers     map[uuid.UUID]string
	subs          map[uuid.UUID]store.SubscriptionRow
	subsByDodo    map[string]uuid.UUID
	entitlements  map[uuid.UUID]domain.Entitlement
	events        map[string]struct{}
	users         map[uuid.UUID]struct{}
	credits       map[uuid.UUID]store.CreditAccount
	creditTx      map[string]store.CreditTx
	usage         []store.UsageEvent
	jobs          map[uuid.UUID]store.GenerationJob
	jobsByIdem    map[string]uuid.UUID
	projects      map[uuid.UUID]store.Project
	productEvents []store.ProductEvent
	presence      map[uuid.UUID]presenceRow
}

type presenceRow struct {
	SessionID  string
	LastSeenAt time.Time
	Activity   string
}

func catalogPlan(id domain.PlanID) domain.Plan {
	lim := domain.Catalog[id]
	return domain.Plan{
		ID:                 id,
		Label:              lim.Label,
		Active:             true,
		MonthlyCredits:     lim.Generations,
		MonthlyGenerations: lim.Generations,
		MonthlyMidi:        lim.MidiGenerations,
		MonthlyEdits:       lim.Edits,
		MaxTracks:          lim.MaxTracks,
	}
}

func New() *Store {
	return &Store{
		plans: map[domain.PlanID]domain.Plan{
			domain.PlanFree:     catalogPlan(domain.PlanFree),
			domain.PlanHobby:    catalogPlan(domain.PlanHobby),
			domain.PlanCreator:  catalogPlan(domain.PlanCreator),
			domain.PlanProducer: catalogPlan(domain.PlanProducer),
		},
		customers:     map[uuid.UUID]string{},
		subs:          map[uuid.UUID]store.SubscriptionRow{},
		subsByDodo:    map[string]uuid.UUID{},
		entitlements:  map[uuid.UUID]domain.Entitlement{},
		events:        map[string]struct{}{},
		users:         map[uuid.UUID]struct{}{},
		credits:       map[uuid.UUID]store.CreditAccount{},
		creditTx:      map[string]store.CreditTx{},
		jobs:          map[uuid.UUID]store.GenerationJob{},
		jobsByIdem:    map[string]uuid.UUID{},
		projects:      map[uuid.UUID]store.Project{},
		productEvents: nil,
		presence:      map[uuid.UUID]presenceRow{},
	}
}

func (s *Store) enter(ctx context.Context) func() {
	if ctx != nil {
		if v, ok := ctx.Value(ctxKey{}).(bool); ok && v {
			return func() {}
		}
	}
	s.mu.Lock()
	return s.mu.Unlock
}

func (s *Store) WithTx(ctx context.Context, fn func(ctx context.Context) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return fn(context.WithValue(ctx, ctxKey{}, true))
}

func (s *Store) GetPlan(ctx context.Context, id domain.PlanID) (domain.Plan, error) {
	defer s.enter(ctx)()
	p, ok := s.plans[id]
	if !ok {
		return domain.Plan{}, store.ErrNotFound
	}
	return p, nil
}

func (s *Store) UpsertCustomer(ctx context.Context, userID uuid.UUID, dodoCustomerID string) error {
	defer s.enter(ctx)()
	s.customers[userID] = dodoCustomerID
	s.users[userID] = struct{}{}
	return nil
}

func (s *Store) CustomerIDByUser(ctx context.Context, userID uuid.UUID) (string, bool, error) {
	defer s.enter(ctx)()
	id, ok := s.customers[userID]
	return id, ok, nil
}

func (s *Store) UserByDodoCustomer(ctx context.Context, dodoCustomerID string) (uuid.UUID, bool, error) {
	defer s.enter(ctx)()
	for u, d := range s.customers {
		if d == dodoCustomerID {
			return u, true, nil
		}
	}
	return uuid.UUID{}, false, nil
}

func (s *Store) UpsertSubscription(ctx context.Context, row store.SubscriptionRow) (uuid.UUID, error) {
	defer s.enter(ctx)()
	if id, ok := s.subsByDodo[row.DodoSubscriptionID]; ok {
		row.ID = id
		s.subs[id] = row
		return id, nil
	}
	if row.ID == uuid.Nil {
		row.ID = uuid.New()
	}
	s.subs[row.ID] = row
	s.subsByDodo[row.DodoSubscriptionID] = row.ID
	s.users[row.UserID] = struct{}{}
	return row.ID, nil
}

func (s *Store) ClearEntitling(ctx context.Context, userID uuid.UUID, except uuid.UUID) error {
	defer s.enter(ctx)()
	for id, row := range s.subs {
		if row.UserID == userID && row.ID != except {
			row.IsEntitling = false
			s.subs[id] = row
		}
	}
	return nil
}

func (s *Store) SetEntitling(ctx context.Context, subscriptionID uuid.UUID, entitling bool) error {
	defer s.enter(ctx)()
	row, ok := s.subs[subscriptionID]
	if !ok {
		return store.ErrNotFound
	}
	row.IsEntitling = entitling
	s.subs[subscriptionID] = row
	return nil
}

func (s *Store) EntitlingSubscription(ctx context.Context, userID uuid.UUID) (*store.SubscriptionRow, error) {
	defer s.enter(ctx)()
	for _, row := range s.subs {
		if row.UserID == userID && row.IsEntitling {
			cp := row
			return &cp, nil
		}
	}
	return nil, nil
}

func (s *Store) UpsertUserEntitlement(ctx context.Context, userID uuid.UUID, subID *uuid.UUID, ent domain.Entitlement) error {
	defer s.enter(ctx)()
	s.entitlements[userID] = ent
	return nil
}

func (s *Store) InsertBillingEvent(ctx context.Context, webhookID, eventType string, payload []byte) (bool, error) {
	defer s.enter(ctx)()
	if _, ok := s.events[webhookID]; ok {
		return false, nil
	}
	s.events[webhookID] = struct{}{}
	_, _ = eventType, payload
	return true, nil
}

func (s *Store) EnsureUser(ctx context.Context, userID uuid.UUID) error {
	defer s.enter(ctx)()
	s.users[userID] = struct{}{}
	return nil
}

func (s *Store) EnsureCreditAccount(ctx context.Context, userID uuid.UUID) error {
	defer s.enter(ctx)()
	if _, ok := s.credits[userID]; !ok {
		s.credits[userID] = store.CreditAccount{UserID: userID}
	}
	s.users[userID] = struct{}{}
	return nil
}

func (s *Store) LockCreditAccount(ctx context.Context, userID uuid.UUID) (store.CreditAccount, error) {
	defer s.enter(ctx)()
	acct, ok := s.credits[userID]
	if !ok {
		acct = store.CreditAccount{UserID: userID}
		s.credits[userID] = acct
	}
	return acct, nil
}

func (s *Store) UpdateCreditAccount(ctx context.Context, acct store.CreditAccount) error {
	defer s.enter(ctx)()
	s.credits[acct.UserID] = acct
	return nil
}

func (s *Store) GetCreditAccount(ctx context.Context, userID uuid.UUID) (store.CreditAccount, error) {
	defer s.enter(ctx)()
	acct, ok := s.credits[userID]
	if !ok {
		return store.CreditAccount{UserID: userID}, nil
	}
	return acct, nil
}

func (s *Store) InsertCreditTx(ctx context.Context, tx store.CreditTx) error {
	defer s.enter(ctx)()
	if _, ok := s.creditTx[tx.IdempotencyKey]; ok {
		return store.ErrConflict
	}
	if tx.ID == uuid.Nil {
		tx.ID = uuid.New()
	}
	s.creditTx[tx.IdempotencyKey] = tx
	return nil
}

func (s *Store) CreditTxByIdempotency(ctx context.Context, key string) (*store.CreditTx, error) {
	defer s.enter(ctx)()
	tx, ok := s.creditTx[key]
	if !ok {
		return nil, nil
	}
	cp := tx
	return &cp, nil
}

func (s *Store) InsertUsage(ctx context.Context, ev store.UsageEvent) error {
	defer s.enter(ctx)()
	if ev.ID == uuid.Nil {
		ev.ID = uuid.New()
	}
	if ev.CreatedAt.IsZero() {
		ev.CreatedAt = time.Now().UTC()
	}
	if ev.Metadata == nil {
		ev.Metadata = json.RawMessage(`{}`)
	}
	s.usage = append(s.usage, ev)
	return nil
}

func (s *Store) ListUsage(ctx context.Context, userID uuid.UUID, limit int) ([]store.UsageEvent, error) {
	defer s.enter(ctx)()
	var out []store.UsageEvent
	for i := len(s.usage) - 1; i >= 0; i-- {
		if s.usage[i].UserID != userID {
			continue
		}
		out = append(out, s.usage[i])
		if limit > 0 && len(out) >= limit {
			break
		}
	}
	return out, nil
}

func (s *Store) InsertGeneration(ctx context.Context, job store.GenerationJob) error {
	defer s.enter(ctx)()
	if job.ID == uuid.Nil {
		job.ID = uuid.New()
	}
	now := time.Now().UTC()
	if job.CreatedAt.IsZero() {
		job.CreatedAt = now
	}
	job.UpdatedAt = now
	if job.IdempotencyKey != "" {
		k := job.UserID.String() + ":" + job.IdempotencyKey
		if _, ok := s.jobsByIdem[k]; ok {
			return store.ErrConflict
		}
		s.jobsByIdem[k] = job.ID
	}
	s.jobs[job.ID] = job
	return nil
}

func (s *Store) GetGeneration(ctx context.Context, id uuid.UUID) (store.GenerationJob, error) {
	defer s.enter(ctx)()
	job, ok := s.jobs[id]
	if !ok {
		return store.GenerationJob{}, store.ErrNotFound
	}
	return job, nil
}

func (s *Store) GenerationByIdempotency(ctx context.Context, userID uuid.UUID, key string) (*store.GenerationJob, error) {
	defer s.enter(ctx)()
	id, ok := s.jobsByIdem[userID.String()+":"+key]
	if !ok {
		return nil, nil
	}
	job := s.jobs[id]
	return &job, nil
}

func (s *Store) UpdateGeneration(ctx context.Context, job store.GenerationJob) error {
	defer s.enter(ctx)()
	job.UpdatedAt = time.Now().UTC()
	s.jobs[job.ID] = job
	return nil
}

func (s *Store) InsertProject(ctx context.Context, p store.Project) error {
	defer s.enter(ctx)()
	if p.ID == uuid.Nil {
		p.ID = uuid.New()
	}
	now := time.Now().UTC()
	p.CreatedAt = now
	p.UpdatedAt = now
	s.projects[p.ID] = p
	return nil
}

func (s *Store) GetProject(ctx context.Context, id uuid.UUID) (store.Project, error) {
	defer s.enter(ctx)()
	p, ok := s.projects[id]
	if !ok {
		return store.Project{}, store.ErrNotFound
	}
	return p, nil
}

func (s *Store) ProjectByLocalID(ctx context.Context, owner uuid.UUID, localID string) (*store.Project, error) {
	defer s.enter(ctx)()
	for _, p := range s.projects {
		if p.OwnerID == owner && p.LocalProjectID == localID {
			cp := p
			return &cp, nil
		}
	}
	return nil, nil
}

func (s *Store) ListProjects(ctx context.Context, owner uuid.UUID) ([]store.Project, error) {
	defer s.enter(ctx)()
	var out []store.Project
	for _, p := range s.projects {
		if p.OwnerID == owner {
			out = append(out, p)
		}
	}
	return out, nil
}

func (s *Store) UpdateProject(ctx context.Context, p store.Project) error {
	defer s.enter(ctx)()
	p.UpdatedAt = time.Now().UTC()
	s.projects[p.ID] = p
	return nil
}

func (s *Store) DeleteProject(ctx context.Context, id uuid.UUID) error {
	defer s.enter(ctx)()
	if _, ok := s.projects[id]; !ok {
		return store.ErrNotFound
	}
	delete(s.projects, id)
	return nil
}

func (s *Store) InsertProductEvent(ctx context.Context, ev store.ProductEvent) error {
	defer s.enter(ctx)()
	if ev.ID == uuid.Nil {
		ev.ID = uuid.New()
	}
	if ev.OccurredAt.IsZero() {
		ev.OccurredAt = time.Now().UTC()
	}
	if len(ev.Metadata) == 0 {
		ev.Metadata = json.RawMessage(`{}`)
	}
	s.productEvents = append(s.productEvents, ev)
	return nil
}

func (s *Store) ProductEvents() []store.ProductEvent {
	defer s.enter(context.Background())()
	out := make([]store.ProductEvent, len(s.productEvents))
	copy(out, s.productEvents)
	return out
}

func (s *Store) TouchPresence(ctx context.Context, userID uuid.UUID, sessionID, activity string) error {
	defer s.enter(ctx)()
	s.presence[userID] = presenceRow{
		SessionID:  sessionID,
		LastSeenAt: time.Now().UTC(),
		Activity:   activity,
	}
	return nil
}

func (s *Store) Presence(userID uuid.UUID) (presenceRow, bool) {
	defer s.enter(context.Background())()
	row, ok := s.presence[userID]
	return row, ok
}
