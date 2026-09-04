package projects

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/store"
)

type Service struct {
	db store.Store
}

func New(db store.Store) *Service {
	return &Service{db: db}
}

type UpsertInput struct {
	OwnerID        uuid.UUID
	LocalProjectID string
	Name           string
	BPM            *int
	Key            string
}

func (s *Service) Create(ctx context.Context, in UpsertInput) (store.Project, error) {
	if strings.TrimSpace(in.LocalProjectID) == "" {
		in.LocalProjectID = uuid.NewString()
	}
	if strings.TrimSpace(in.Name) == "" {
		in.Name = "Untitled"
	}
	if err := s.db.EnsureUser(ctx, in.OwnerID); err != nil {
		return store.Project{}, err
	}
	if existing, err := s.db.ProjectByLocalID(ctx, in.OwnerID, in.LocalProjectID); err != nil {
		return store.Project{}, err
	} else if existing != nil {
		return *existing, nil
	}
	p := store.Project{
		ID:             uuid.New(),
		OwnerID:        in.OwnerID,
		LocalProjectID: in.LocalProjectID,
		Name:           in.Name,
		BPM:            in.BPM,
		Key:            in.Key,
	}
	now := time.Now().UTC()
	p.LastOpenedAt = &now
	if err := s.db.InsertProject(ctx, p); err != nil {
		return store.Project{}, err
	}
	return s.db.GetProject(ctx, p.ID)
}

func (s *Service) Get(ctx context.Context, owner, id uuid.UUID) (store.Project, error) {
	p, err := s.db.GetProject(ctx, id)
	if err != nil {
		return store.Project{}, err
	}
	if p.OwnerID != owner {
		return store.Project{}, store.ErrForbidden
	}
	return p, nil
}

func (s *Service) List(ctx context.Context, owner uuid.UUID) ([]store.Project, error) {
	return s.db.ListProjects(ctx, owner)
}

func (s *Service) Update(ctx context.Context, owner, id uuid.UUID, in UpsertInput) (store.Project, error) {
	p, err := s.Get(ctx, owner, id)
	if err != nil {
		return store.Project{}, err
	}
	if in.Name != "" {
		p.Name = in.Name
	}
	if in.BPM != nil {
		p.BPM = in.BPM
	}
	if in.Key != "" {
		p.Key = in.Key
	}
	now := time.Now().UTC()
	p.LastOpenedAt = &now
	if err := s.db.UpdateProject(ctx, p); err != nil {
		return store.Project{}, err
	}
	return s.db.GetProject(ctx, p.ID)
}

func (s *Service) UpsertLocal(ctx context.Context, in UpsertInput) (store.Project, error) {
	if err := s.db.EnsureUser(ctx, in.OwnerID); err != nil {
		return store.Project{}, err
	}
	existing, err := s.db.ProjectByLocalID(ctx, in.OwnerID, in.LocalProjectID)
	if err != nil {
		return store.Project{}, err
	}
	if existing == nil {
		return s.Create(ctx, in)
	}
	return s.Update(ctx, in.OwnerID, existing.ID, in)
}

func (s *Service) Delete(ctx context.Context, owner, id uuid.UUID) error {
	if _, err := s.Get(ctx, owner, id); err != nil {
		return err
	}
	return s.db.DeleteProject(ctx, id)
}
