package entitlements_test

import (
	"testing"
	"time"

	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/entitlements"
)

func TestDeriveActive(t *testing.T) {
	end := time.Now().Add(24 * time.Hour)
	snap := entitlements.Derive(&entitlements.Input{
		PlanID:                  domain.PlanHobby,
		DodoStatus:              domain.DodoActive,
		CancelAtNextBillingDate: false,
		CurrentPeriodEnd:        &end,
	}, time.Now())
	if !snap.Entitled || snap.PlanID != domain.PlanHobby || snap.Status != domain.StatusActive {
		t.Fatalf("%+v", snap)
	}
}

func TestDeriveFreeAndPastDue(t *testing.T) {
	if snap := entitlements.Derive(nil, time.Now()); snap.Entitled {
		t.Fatal("expected free")
	}
	end := time.Now().Add(time.Hour)
	snap := entitlements.Derive(&entitlements.Input{
		PlanID:           domain.PlanCreator,
		DodoStatus:       domain.DodoOnHold,
		CurrentPeriodEnd: &end,
	}, time.Now())
	if snap.Entitled || snap.Status != domain.StatusPastDue {
		t.Fatalf("%+v", snap)
	}
}
