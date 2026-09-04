package generations_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/credits"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
)

func TestGenerationLifecycle(t *testing.T) {
	db := memory.New()
	creditSvc := credits.New(db)
	products := billing.ProductMap{"pdt_hobby": domain.PlanHobby}
	bill := billing.New(db, creditSvc, products)
	svc := generations.New(db, creditSvc, bill, nil)
	user := uuid.New()
	ctx := context.Background()
	end := time.Now().Add(48 * time.Hour)
	if err := bill.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_1",
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end,
		CustomerID:      "cus_1",
	}); err != nil {
		t.Fatal(err)
	}

	res, err := svc.Create(ctx, generations.CreateInput{UserID: user, Kind: "create_song", Provider: "local", IdempotencyKey: "idem-1"})
	if err != nil {
		t.Fatal(err)
	}
	if res.Job.Status != generations.StatusReserved {
		t.Fatalf("status=%s", res.Job.Status)
	}
	again, err := svc.Create(ctx, generations.CreateInput{UserID: user, Provider: "local", IdempotencyKey: "idem-1"})
	if err != nil {
		t.Fatal(err)
	}
	if again.Job.ID != res.Job.ID {
		t.Fatal("idempotency failed")
	}
	other := uuid.New()
	if _, err := svc.Get(ctx, other, res.Job.ID); err == nil {
		t.Fatal("expected forbidden")
	}
	if err := svc.Complete(ctx, user, res.Job.ID); err != nil {
		t.Fatal(err)
	}
	if err := svc.Complete(ctx, user, res.Job.ID); err != nil {
		t.Fatal(err)
	}
	job, _ := svc.Get(ctx, user, res.Job.ID)
	if job.Status != generations.StatusCompleted {
		t.Fatalf("%s", job.Status)
	}

	res2, err := svc.Create(ctx, generations.CreateInput{UserID: user, Provider: "local"})
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.Fail(ctx, user, res2.Job.ID, "boom"); err != nil {
		t.Fatal(err)
	}
	if err := svc.Complete(ctx, user, res2.Job.ID); err == nil {
		t.Fatal("complete after fail")
	}
	bal, _ := creditSvc.Balance(ctx, user)
	if bal.Reserved != 0 {
		t.Fatalf("reserved leftover %+v", bal)
	}
}

func TestNotEntitled(t *testing.T) {
	db := memory.New()
	creditSvc := credits.New(db)
	bill := billing.New(db, creditSvc, nil)
	svc := generations.New(db, creditSvc, bill, nil)
	_, err := svc.Create(context.Background(), generations.CreateInput{UserID: uuid.New(), Provider: "local"})
	if !generations.NotEntitled(err) {
		t.Fatalf("got %v", err)
	}
}
