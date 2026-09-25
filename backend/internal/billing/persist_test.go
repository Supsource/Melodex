package billing_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

func TestWebhookIdempotentGrant(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	svc := billing.New(db, usageSvc, billing.ProductMap{"pdt_hobby": domain.PlanHobby})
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
	if ent.GenerationLimit != 50 || ent.MidiGenerationLimit != 100 || ent.EditLimit != 500 {
		t.Fatalf("limits %+v", ent)
	}
	if err := svc.PersistSubscription(ctx, user, sub); err != nil {
		t.Fatal(err)
	}
	bal, _ := usageSvc.Balance(ctx, user)
	if bal.GenerationAvailable != 50 || bal.MidiAvailable != 100 || bal.EditAvailable != 500 {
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
	usageSvc := usage.New(db)
	svc := billing.New(db, usageSvc, nil)
	ent, err := svc.EffectiveEntitlement(context.Background(), uuid.New())
	if err != nil || ent.Entitled || ent.PlanID != domain.PlanFree {
		t.Fatalf("%+v %v", ent, err)
	}
	if ent.GenerationLimit != 2 || ent.MidiGenerationLimit != 5 || ent.EditLimit != 15 {
		t.Fatalf("free limits %+v", ent)
	}
}

func TestRenewalResetsMeters(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	svc := billing.New(db, usageSvc, billing.ProductMap{"pdt_hobby": domain.PlanHobby})
	user := uuid.New()
	ctx := context.Background()
	end1 := time.Now().Add(24 * time.Hour)
	if err := svc.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_r",
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end1,
		CustomerID:      "cus_r",
	}); err != nil {
		t.Fatal(err)
	}
	gen := uuid.New()
	_ = db.WithTx(ctx, func(ctx context.Context) error {
		return usageSvc.Reserve(ctx, user, gen, usage.MeterGeneration, "reserve:"+gen.String())
	})
	_ = db.WithTx(ctx, func(ctx context.Context) error {
		return usageSvc.Commit(ctx, user, gen, usage.MeterGeneration, "commit:"+gen.String())
	})
	end2 := end1.Add(30 * 24 * time.Hour)
	if err := svc.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_r",
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end2,
		CustomerID:      "cus_r",
	}); err != nil {
		t.Fatal(err)
	}
	bal, _ := usageSvc.Balance(ctx, user)
	if bal.GenerationAvailable != 50 || bal.MidiAvailable != 100 || bal.EditAvailable != 500 {
		t.Fatalf("renewal should reset %+v", bal)
	}
}

func TestCancelThenExpireTransitionsToFree(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	svc := billing.New(db, usageSvc, billing.ProductMap{"pdt_hobby": domain.PlanHobby})
	user := uuid.New()
	ctx := context.Background()
	end := time.Now().Add(24 * time.Hour)
	if err := svc.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:          "sub_c",
		ProductID:               "pdt_hobby",
		Status:                  "cancelled",
		CancelAtNextBillingDate: true,
		NextBillingDate:         &end,
		CustomerID:              "cus_c",
	}); err != nil {
		t.Fatal(err)
	}
	ent, _ := svc.EffectiveEntitlement(ctx, user)
	if !ent.Entitled || ent.PlanID != domain.PlanHobby {
		t.Fatalf("should keep paid in period %+v", ent)
	}
	past := time.Now().Add(-time.Hour)
	if err := svc.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:          "sub_c",
		ProductID:               "pdt_hobby",
		Status:                  "cancelled",
		CancelAtNextBillingDate: true,
		NextBillingDate:         &past,
		CustomerID:              "cus_c",
	}); err != nil {
		t.Fatal(err)
	}
	ent, _ = svc.EffectiveEntitlement(ctx, user)
	if ent.Entitled || ent.PlanID != domain.PlanFree {
		t.Fatalf("should be free after period %+v", ent)
	}
	if ent.GenerationLimit != 2 || ent.MidiGenerationLimit != 5 || ent.EditLimit != 15 {
		t.Fatalf("free limits after cancel %+v", ent)
	}
}

func TestStaleWebhookDoesNotStealPaidEntitlement(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	svc := billing.New(db, usageSvc, billing.ProductMap{"pdt_hobby": domain.PlanHobby, "pdt_old": domain.PlanHobby})
	user := uuid.New()
	ctx := context.Background()
	end := time.Now().Add(24 * time.Hour)
	if err := svc.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_live",
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end,
		CustomerID:      "cus_live",
	}); err != nil {
		t.Fatal(err)
	}
	past := time.Now().Add(-time.Hour)
	if err := svc.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:          "sub_stale",
		ProductID:               "pdt_old",
		Status:                  "cancelled",
		CancelAtNextBillingDate: true,
		NextBillingDate:         &past,
		CustomerID:              "cus_stale",
	}); err != nil {
		t.Fatal(err)
	}
	ent, err := svc.EffectiveEntitlement(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if !ent.Entitled || ent.PlanID != domain.PlanHobby || ent.GenerationsRemaining != 50 {
		t.Fatalf("stale webhook must not demote paid user %+v", ent)
	}
}

func TestUpgradeFromFreeMidMonth(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	svc := billing.New(db, usageSvc, billing.ProductMap{"pdt_hobby": domain.PlanHobby})
	user := uuid.New()
	ctx := context.Background()
	ent, _ := svc.EffectiveEntitlement(ctx, user)
	if ent.GenerationsRemaining != 2 || ent.MidiGenerationsRemaining != 5 || ent.EditsRemaining != 15 {
		t.Fatalf("free start %+v", ent)
	}
	end := time.Now().Add(20 * 24 * time.Hour)
	if err := svc.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_up",
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end,
		CustomerID:      "cus_up",
	}); err != nil {
		t.Fatal(err)
	}
	ent, _ = svc.EffectiveEntitlement(ctx, user)
	if ent.PlanID != domain.PlanHobby || ent.GenerationsRemaining != 50 || ent.MidiGenerationsRemaining != 100 || ent.EditsRemaining != 500 {
		t.Fatalf("upgrade should grant full paid %+v", ent)
	}
}
