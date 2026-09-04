package credits_test

import (
	"context"
	"sync"
	"testing"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/credits"
	"github.com/Supsource/Melodex/backend/internal/store"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
)

func setup(t *testing.T) (*credits.Service, store.Store, uuid.UUID) {
	t.Helper()
	db := memory.New()
	svc := credits.New(db)
	user := uuid.New()
	ctx := context.Background()
	if err := db.EnsureUser(ctx, user); err != nil {
		t.Fatal(err)
	}
	if err := svc.GrantPeriod(ctx, user, uuid.New(), 5, "grant-init"); err != nil {
		t.Fatal(err)
	}
	return svc, db, user
}

func TestReserveCommitRelease(t *testing.T) {
	svc, db, user := setup(t)
	ctx := context.Background()
	job := uuid.New()
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		return svc.Reserve(ctx, user, job, "reserve:"+job.String())
	}); err != nil {
		t.Fatal(err)
	}
	bal, _ := svc.Balance(ctx, user)
	if bal.Available != 4 || bal.Reserved != 1 {
		t.Fatalf("%+v", bal)
	}
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		return svc.Commit(ctx, user, job, "commit:"+job.String())
	}); err != nil {
		t.Fatal(err)
	}
	bal, _ = svc.Balance(ctx, user)
	if bal.Available != 4 || bal.Reserved != 0 {
		t.Fatalf("after commit %+v", bal)
	}

	job2 := uuid.New()
	_ = db.WithTx(ctx, func(ctx context.Context) error {
		return svc.Reserve(ctx, user, job2, "reserve:"+job2.String())
	})
	_ = db.WithTx(ctx, func(ctx context.Context) error {
		return svc.Release(ctx, user, job2, "release:"+job2.String())
	})
	bal, _ = svc.Balance(ctx, user)
	if bal.Available != 4 || bal.Reserved != 0 {
		t.Fatalf("after release %+v", bal)
	}
}

func TestInsufficientAndIdempotentGrant(t *testing.T) {
	svc, db, user := setup(t)
	ctx := context.Background()
	for i := 0; i < 5; i++ {
		job := uuid.New()
		if err := db.WithTx(ctx, func(ctx context.Context) error {
			return svc.Reserve(ctx, user, job, "r"+job.String())
		}); err != nil {
			t.Fatal(err)
		}
	}
	err := db.WithTx(ctx, func(ctx context.Context) error {
		return svc.Reserve(ctx, user, uuid.New(), "too-many")
	})
	if !credits.IsInsufficient(err) {
		t.Fatalf("expected insufficient, got %v", err)
	}
	if err := svc.GrantPeriod(ctx, user, uuid.New(), 5, "grant-init"); err != nil {
		t.Fatal(err)
	}
	bal, _ := svc.Balance(ctx, user)
	if bal.Available != 0 {
		t.Fatalf("double grant? %+v", bal)
	}
}

func TestConcurrentReserve(t *testing.T) {
	svc, db, user := setup(t)
	ctx := context.Background()
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			job := uuid.New()
			errs <- db.WithTx(ctx, func(ctx context.Context) error {
				return svc.Reserve(ctx, user, job, "r:"+job.String())
			})
		}()
	}
	wg.Wait()
	close(errs)
	ok, fail := 0, 0
	for err := range errs {
		if err == nil {
			ok++
		} else {
			fail++
		}
	}
	if ok != 5 || fail != 3 {
		t.Fatalf("ok=%d fail=%d", ok, fail)
	}
}
