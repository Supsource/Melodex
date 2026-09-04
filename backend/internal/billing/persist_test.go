package billing_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/credits"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
)

func TestWebhookIdempotentGrant(t *testing.T) {
	db := memory.New()
	creditSvc := credits.New(db)
	svc := billing.New(db, creditSvc, billing.ProductMap{"pdt_hobby": domain.PlanHobby})
	user := uuid.New()
	ctx := context.Background()
	end := time.Now().Add(24 * time.Hour)
	sub := billing.DodoSubscription{
		SubscriptionID:  "sub_abc",
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end,
		CustomerID:      "cus_abc",
	}
	if err := svc.PersistSubscription(ctx, user, sub); err != nil {
		t.Fatal(err)
	}
	ent, err := svc.EffectiveEntitlement(ctx, user)
	if err != nil || !ent.Entitled || ent.PlanID != domain.PlanHobby {
		t.Fatalf("%+v %v", ent, err)
	}
	if err := svc.PersistSubscription(ctx, user, sub); err != nil {
		t.Fatal(err)
	}
	bal, _ := creditSvc.Balance(ctx, user)
	if bal.Available != 50 {
		t.Fatalf("grant not idempotent: %+v", bal)
	}
	inserted, err := svc.RecordWebhook(ctx, "wh_1", "subscription.active", []byte(`{}`))
	if err != nil || !inserted {
		t.Fatal(err)
	}
	inserted, err = svc.RecordWebhook(ctx, "wh_1", "subscription.active", []byte(`{}`))
	if err != nil || inserted {
		t.Fatalf("duplicate insert inserted=%v err=%v", inserted, err)
	}
}

func TestFreeEntitlement(t *testing.T) {
	db := memory.New()
	svc := billing.New(db, credits.New(db), nil)
	ent, err := svc.EffectiveEntitlement(context.Background(), uuid.New())
	if err != nil || ent.Entitled || ent.PlanID != domain.PlanFree {
		t.Fatalf("%+v %v", ent, err)
	}
}
