package projects_test

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/projects"
	"github.com/Supsource/Melodex/backend/internal/store"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
)

func TestProjectOwnership(t *testing.T) {
	svc := projects.New(memory.New())
	owner := uuid.New()
	other := uuid.New()
	ctx := context.Background()
	p, err := svc.Create(ctx, projects.UpsertInput{OwnerID: owner, LocalProjectID: "local-1", Name: "Song"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Get(ctx, other, p.ID); err != store.ErrForbidden {
		t.Fatalf("got %v", err)
	}
	got, err := svc.Get(ctx, owner, p.ID)
	if err != nil || got.Name != "Song" {
		t.Fatalf("%+v %v", got, err)
	}
	list, _ := svc.List(ctx, owner)
	if len(list) != 1 {
		t.Fatalf("len=%d", len(list))
	}
	if err := svc.Delete(ctx, other, p.ID); err != store.ErrForbidden {
		t.Fatalf("delete %v", err)
	}
}
