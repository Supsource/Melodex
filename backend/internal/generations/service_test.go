package generations_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/store"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

func TestGenerationLifecycle(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	products := billing.ProductMap{"pdt_hobby": domain.PlanHobby}
	bill := billing.New(db, usageSvc, products)
	svc := generations.New(db, usageSvc, bill, nil)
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

	res, err := svc.Create(ctx, generations.CreateInput{
		UserID: user, Provider: "local", IdempotencyKey: "idem-1",
		Prompt: "Create a chill lo-fi beat at 85 BPM", Operation: "song_generation",
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Job.Status != generations.StatusReserved {
		t.Fatalf("status=%s", res.Job.Status)
	}
	if res.Job.PromptExcerpt == "" || strings.Contains(res.Job.PromptExcerpt, "@") {
		t.Fatalf("prompt excerpt=%q", res.Job.PromptExcerpt)
	}
	if res.Job.Meter != string(usage.MeterGeneration) {
		t.Fatalf("meter=%s", res.Job.Meter)
	}
	again, err := svc.Create(ctx, generations.CreateInput{
		UserID: user, Provider: "local", IdempotencyKey: "idem-1",
		Prompt: "Create a chill lo-fi beat at 85 BPM", Operation: "song_generation",
	})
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

	res2, err := svc.Create(ctx, generations.CreateInput{
		UserID: user, Provider: "local",
		Prompt: "Tighten the drums", Operation: "project_edit",
	})
	if err != nil {
		t.Fatal(err)
	}
	if res2.Job.Meter != string(usage.MeterEdit) {
		t.Fatalf("expected edit, got %s", res2.Job.Meter)
	}
	if err := svc.Fail(ctx, user, res2.Job.ID, "boom"); err != nil {
		t.Fatal(err)
	}
	if err := svc.Complete(ctx, user, res2.Job.ID); err == nil {
		t.Fatal("complete after fail")
	}
	bal, _ := usageSvc.Balance(ctx, user)
	if bal.GenerationReserved != 0 || bal.EditReserved != 0 {
		t.Fatalf("reserved leftover %+v", bal)
	}
	if bal.GenerationAvailable != 9 {
		t.Fatalf("generation after one commit %+v", bal)
	}
	if bal.EditAvailable != 100 {
		t.Fatalf("failed edit should not consume %+v", bal)
	}
}

type rejectRemote struct{}

func (rejectRemote) Generate(context.Context, store.GenerationJob) error {
	return errors.New("remote provider should not run for lyria")
}

func TestLyriaProviderReservesWithoutRemote(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, nil)
	svc := generations.New(db, usageSvc, bill, rejectRemote{})
	user := uuid.New()
	res, err := svc.Create(context.Background(), generations.CreateInput{
		UserID: user, Provider: "lyria", Prompt: "Create a chill lo-fi beat at 85 BPM", Operation: "song_generation",
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Job.Provider != "lyria" || res.Job.Status != generations.StatusReserved {
		t.Fatalf("job=%+v", res.Job)
	}
}

func TestFreeUserCanCreate(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, nil)
	svc := generations.New(db, usageSvc, bill, nil)
	user := uuid.New()
	res, err := svc.Create(context.Background(), generations.CreateInput{UserID: user, Provider: "local", Prompt: "Create a chill lo-fi beat at 85 BPM", Operation: "song_generation"})
	if err != nil {
		t.Fatal(err)
	}
	if res.Job.Meter != string(usage.MeterGeneration) {
		t.Fatalf("%s", res.Job.Meter)
	}
}

func TestClientKindCannotPickMeter(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, nil)
	svc := generations.New(db, usageSvc, bill, nil)
	user := uuid.New()
	res, err := svc.Create(context.Background(), generations.CreateInput{
		UserID: user, Provider: "local", Kind: "project_edit",
		Prompt: "Create a chill lo-fi beat at 85 BPM", Operation: "song_generation",
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Job.Meter != string(usage.MeterGeneration) || res.Job.OperationType != string(usage.OpSongGeneration) {
		t.Fatalf("client kind leaked %+v", res.Job)
	}
}

func TestFailDoesNotWriteUsageEvent(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, nil)
	svc := generations.New(db, usageSvc, bill, nil)
	user := uuid.New()
	ctx := context.Background()
	res, err := svc.Create(ctx, generations.CreateInput{UserID: user, Provider: "local", Prompt: "Create a chill lo-fi beat at 85 BPM", Operation: "song_generation"})
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.Fail(ctx, user, res.Job.ID, "infra"); err != nil {
		t.Fatal(err)
	}
	events, _ := db.ListUsage(ctx, user, 10)
	if len(events) != 0 {
		t.Fatalf("fail wrote usage %+v", events)
	}
}
