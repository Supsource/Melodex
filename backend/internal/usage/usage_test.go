package usage_test

import (
	"context"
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

func setupPaid(t *testing.T, product string, plan domain.PlanID) (*usage.Service, *generations.Service, *billing.Service, store.Store, uuid.UUID) {
	t.Helper()
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, billing.ProductMap{product: plan})
	gen := generations.New(db, usageSvc, bill, nil)
	user := uuid.New()
	end := time.Now().Add(48 * time.Hour)
	if err := bill.PersistSubscription(context.Background(), user, billing.DodoSubscription{
		SubscriptionID:  "sub-" + user.String(),
		ProductID:       product,
		Status:          "active",
		NextBillingDate: &end,
		CustomerID:      "cus-" + user.String(),
	}); err != nil {
		t.Fatal(err)
	}
	return usageSvc, gen, bill, db, user
}

func consume(t *testing.T, gen *generations.Service, user uuid.UUID, prompt string, tracks []string, n int) {
	t.Helper()
	ctx := context.Background()
	for i := 0; i < n; i++ {
		res, err := gen.Create(ctx, generations.CreateInput{UserID: user, Provider: "local", Prompt: prompt, TrackTypes: tracks})
		if err != nil {
			t.Fatalf("create %d: %v", i, err)
		}
		if err := gen.Complete(ctx, user, res.Job.ID); err != nil {
			t.Fatalf("complete %d: %v", i, err)
		}
	}
}

func TestFreeLimits(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, nil)
	gen := generations.New(db, usageSvc, bill, nil)
	user := uuid.New()
	consume(t, gen, user, "Create a chill lo-fi beat at 85 BPM", nil, 2)
	_, err := gen.Create(context.Background(), generations.CreateInput{UserID: user, Provider: "local", Prompt: "Create a chill lo-fi beat at 85 BPM"})
	if !usage.IsInsufficient(err) {
		t.Fatalf("expected insufficient gens, got %v", err)
	}
	meter, _ := usage.MeterOf(err)
	if meter != usage.MeterSong {
		t.Fatalf("meter %s", meter)
	}
	consume(t, gen, user, "Make the chorus punchier", []string{"drums", "bass", "piano"}, 15)
	_, err = gen.Create(context.Background(), generations.CreateInput{
		UserID: user, Provider: "local", Prompt: "Make the chorus punchier", TrackTypes: []string{"drums", "bass"},
	})
	if !usage.IsInsufficient(err) {
		t.Fatalf("expected insufficient edits, got %v", err)
	}
}

func TestFreeExhaustOneMeterKeepsTheOther(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, nil)
	gen := generations.New(db, usageSvc, bill, nil)
	user := uuid.New()
	consume(t, gen, user, "Create a chill lo-fi beat at 85 BPM", nil, 2)
	res, err := gen.Create(context.Background(), generations.CreateInput{
		UserID: user, Provider: "local", Prompt: "Make the bass darker", TrackTypes: []string{"bass"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Job.Meter != string(usage.MeterEdit) {
		t.Fatalf("%s", res.Job.Meter)
	}
}

func TestPlanLimits(t *testing.T) {
	cases := []struct {
		product string
		plan    domain.PlanID
		gens    int
		midi    int
		edits   int
		tracks  int
	}{
		{"pdt_hobby", domain.PlanHobby, 50, 100, 500, 16},
		{"pdt_creator", domain.PlanCreator, 120, 300, 1500, 32},
		{"pdt_producer", domain.PlanProducer, 250, 750, 4000, 64},
	}
	for _, tc := range cases {
		t.Run(string(tc.plan), func(t *testing.T) {
			usageSvc, _, bill, _, user := setupPaid(t, tc.product, tc.plan)
			ent, err := bill.EffectiveEntitlement(context.Background(), user)
			if err != nil {
				t.Fatal(err)
			}
			if ent.GenerationLimit != tc.gens || ent.MidiGenerationLimit != tc.midi || ent.EditLimit != tc.edits {
				t.Fatalf("%+v", ent)
			}
			if ent.MaxTracks == nil || *ent.MaxTracks != tc.tracks {
				t.Fatalf("tracks %+v", ent.MaxTracks)
			}
			bal, _ := usageSvc.Balance(context.Background(), user)
			if int(bal.GenerationAvailable) != tc.gens || int(bal.MidiAvailable) != tc.midi || int(bal.EditAvailable) != tc.edits {
				t.Fatalf("%+v", bal)
			}
		})
	}
}

func TestMetersAreIndependent(t *testing.T) {
	usageSvc, gen, _, _, user := setupPaid(t, "pdt_hobby", domain.PlanHobby)
	consume(t, gen, user, "Create a chill lo-fi beat at 85 BPM", nil, 3)
	consume(t, gen, user, "Change the bassline", []string{"bass"}, 2)
	bal, _ := usageSvc.Balance(context.Background(), user)
	if bal.GenerationAvailable != 47 || bal.EditAvailable != 498 || bal.MidiAvailable != 100 {
		t.Fatalf("%+v", bal)
	}
}

func TestOneTurnOneUnit(t *testing.T) {
	usageSvc, gen, _, _, user := setupPaid(t, "pdt_hobby", domain.PlanHobby)
	res, err := gen.Create(context.Background(), generations.CreateInput{
		UserID: user, Provider: "local",
		Prompt:     "Make the chorus more energetic, add strings and change the bassline",
		TrackTypes: []string{"drums", "bass", "piano"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := gen.Complete(context.Background(), user, res.Job.ID); err != nil {
		t.Fatal(err)
	}
	bal, _ := usageSvc.Balance(context.Background(), user)
	if bal.EditAvailable != 499 || bal.GenerationAvailable != 50 || bal.MidiAvailable != 100 {
		t.Fatalf("compound request must consume one edit %+v", bal)
	}
}

func TestFreeCalendarMonthRollover(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	user := uuid.New()
	ctx := context.Background()
	_ = db.EnsureUser(ctx, user)
	sept := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)
	start, end := usage.UTCMonthBounds(sept)
	if err := usageSvc.SyncPeriod(ctx, usage.PeriodInput{
		UserID: user, PlanID: domain.PlanFree, PeriodStart: start, PeriodEnd: end, Now: sept,
	}); err != nil {
		t.Fatal(err)
	}
	job := uuid.New()
	_ = db.WithTx(ctx, func(ctx context.Context) error {
		return usageSvc.Reserve(ctx, user, job, usage.MeterGeneration, "reserve:"+job.String())
	})
	_ = db.WithTx(ctx, func(ctx context.Context) error {
		return usageSvc.Commit(ctx, user, job, usage.MeterGeneration, "commit:"+job.String())
	})
	oct := time.Date(2026, 10, 2, 0, 0, 0, 0, time.UTC)
	os, oe := usage.UTCMonthBounds(oct)
	if err := usageSvc.SyncPeriod(ctx, usage.PeriodInput{
		UserID: user, PlanID: domain.PlanFree, PeriodStart: os, PeriodEnd: oe, Now: oct,
	}); err != nil {
		t.Fatal(err)
	}
	bal, _ := usageSvc.Balance(ctx, user)
	if bal.GenerationAvailable != 2 || bal.MidiAvailable != 5 || bal.EditAvailable != 15 {
		t.Fatalf("month rollover should reset unused %+v", bal)
	}
}

func TestPeriodSyncZerosStaleReservations(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	user := uuid.New()
	ctx := context.Background()
	_ = db.EnsureUser(ctx, user)
	sept := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)
	start, end := usage.UTCMonthBounds(sept)
	if err := usageSvc.SyncPeriod(ctx, usage.PeriodInput{
		UserID: user, PlanID: domain.PlanFree, PeriodStart: start, PeriodEnd: end, Now: sept,
	}); err != nil {
		t.Fatal(err)
	}
	job := uuid.New()
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		return usageSvc.Reserve(ctx, user, job, usage.MeterGeneration, "reserve:"+job.String())
	}); err != nil {
		t.Fatal(err)
	}
	oct := time.Date(2026, 10, 2, 0, 0, 0, 0, time.UTC)
	os, oe := usage.UTCMonthBounds(oct)
	if err := usageSvc.SyncPeriod(ctx, usage.PeriodInput{
		UserID: user, PlanID: domain.PlanFree, PeriodStart: os, PeriodEnd: oe, Now: oct,
	}); err != nil {
		t.Fatal(err)
	}
	bal, _ := usageSvc.Balance(ctx, user)
	if bal.GenerationReserved != 0 || bal.MidiReserved != 0 || bal.EditReserved != 0 {
		t.Fatalf("stale reservations must zero %+v", bal)
	}
	if bal.GenerationAvailable != 2 || bal.MidiAvailable != 5 || bal.EditAvailable != 15 {
		t.Fatalf("reset after reserved period %+v", bal)
	}
}

func TestEnsureCurrentPeriodRollsFreeMonth(t *testing.T) {
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, nil)
	user := uuid.New()
	ctx := context.Background()
	now := time.Now().UTC()
	prev := now.AddDate(0, -1, 0)
	start, end := usage.UTCMonthBounds(prev)
	if err := usageSvc.SyncPeriod(ctx, usage.PeriodInput{
		UserID: user, PlanID: domain.PlanFree, PeriodStart: start, PeriodEnd: end, Now: prev,
	}); err != nil {
		t.Fatal(err)
	}
	job := uuid.New()
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		return usageSvc.Reserve(ctx, user, job, usage.MeterGeneration, "reserve:"+job.String())
	}); err != nil {
		t.Fatal(err)
	}
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		return usageSvc.Commit(ctx, user, job, usage.MeterGeneration, "commit:"+job.String())
	}); err != nil {
		t.Fatal(err)
	}
	ent, err := bill.EffectiveEntitlement(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if ent.GenerationsRemaining != 2 || ent.MidiGenerationsRemaining != 5 || ent.EditsRemaining != 15 {
		t.Fatalf("EnsureCurrentPeriod must restore Free allowances %+v", ent)
	}
}

func TestPeriodInputPaidVsFree(t *testing.T) {
	user := uuid.New()
	sub := uuid.New()
	now := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)
	end := time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)
	start := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	paid := usage.PeriodInputFromEntitlement(user, domain.Entitlement{
		PlanID:             domain.PlanHobby,
		Entitled:           true,
		CurrentPeriodStart: &start,
		CurrentPeriodEnd:   &end,
	}, &sub, now)
	if paid.PlanID != domain.PlanHobby || paid.SubscriptionID == nil || !paid.PeriodEnd.Equal(end) || !paid.PeriodStart.Equal(start) {
		t.Fatalf("paid input %+v", paid)
	}
	key := usage.PeriodIdempotencyKey(paid.UserID, paid.PlanID, paid.SubscriptionID, paid.PeriodStart, paid.PeriodEnd)
	want := "usage_period:" + user.String() + ":hobby:" + sub.String() + ":2026-10-01T00:00:00Z"
	if key != want {
		t.Fatalf("paid key %s want %s", key, want)
	}
	free := usage.PeriodInputFromEntitlement(user, domain.FreeEntitlement(), nil, now)
	if free.PlanID != domain.PlanFree || free.SubscriptionID != nil {
		t.Fatalf("free input %+v", free)
	}
	os, oe := usage.UTCMonthBounds(now)
	if !free.PeriodStart.Equal(os) || !free.PeriodEnd.Equal(oe) {
		t.Fatalf("free bounds %+v", free)
	}
	freeKey := usage.PeriodIdempotencyKey(free.UserID, free.PlanID, free.SubscriptionID, free.PeriodStart, free.PeriodEnd)
	if freeKey != "usage_period:"+user.String()+":free:cal:2026-09" {
		t.Fatalf("free key %s", freeKey)
	}
}

func TestDuplicateIdempotency(t *testing.T) {
	usageSvc, gen, _, _, user := setupPaid(t, "pdt_hobby", domain.PlanHobby)
	ctx := context.Background()
	a, err := gen.Create(ctx, generations.CreateInput{UserID: user, Provider: "local", IdempotencyKey: "turn-1", Prompt: "Generate a cinematic track"})
	if err != nil {
		t.Fatal(err)
	}
	b, err := gen.Create(ctx, generations.CreateInput{UserID: user, Provider: "local", IdempotencyKey: "turn-1", Prompt: "Generate a cinematic track"})
	if err != nil {
		t.Fatal(err)
	}
	if a.Job.ID != b.Job.ID {
		t.Fatal("double consume")
	}
	bal, _ := usageSvc.Balance(ctx, user)
	if bal.GenerationReserved != 1 {
		t.Fatalf("%+v", bal)
	}
}
