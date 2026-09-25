package usage_test

import (
	"context"
	"sync"
	"testing"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

func consumeMode(t *testing.T, gen *generations.Service, user uuid.UUID, mode, prompt string, tracks []string, n int) {
	t.Helper()
	ctx := context.Background()
	for i := 0; i < n; i++ {
		res, err := gen.Create(ctx, generations.CreateInput{
			UserID: user, Provider: "local", Prompt: prompt, TrackTypes: tracks, GenerationMode: mode,
		})
		if err != nil {
			t.Fatalf("create %s %d: %v", mode, i, err)
		}
		if err := gen.Complete(ctx, user, res.Job.ID); err != nil {
			t.Fatalf("complete %s %d: %v", mode, i, err)
		}
	}
}

func assertRejected(t *testing.T, gen *generations.Service, user uuid.UUID, mode, prompt string, tracks []string, meter usage.Meter) {
	t.Helper()
	_, err := gen.Create(context.Background(), generations.CreateInput{
		UserID: user, Provider: "local", Prompt: prompt, TrackTypes: tracks, GenerationMode: mode,
	})
	if !usage.IsInsufficient(err) {
		t.Fatalf("expected insufficient %s, got %v", meter, err)
	}
	got, _ := usage.MeterOf(err)
	if got != meter {
		t.Fatalf("meter %s want %s", got, meter)
	}
}

func TestAllowanceMatrix(t *testing.T) {
	songPrompt := "Create a chill lo-fi beat at 85 BPM"
	editPrompt := "Make the chorus punchier"
	editTracks := []string{"drums", "bass", "piano"}
	cases := []struct {
		name   string
		plan   domain.PlanID
		songs  int
		midi   int
		edits  int
		tracks int
	}{
		{"free", domain.PlanFree, 2, 5, 15, 8},
		{"hobby", domain.PlanHobby, 50, 100, 500, 16},
		{"creator", domain.PlanCreator, 120, 300, 1500, 32},
		{"producer", domain.PlanProducer, 250, 750, 4000, 64},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			product := "pdt_" + string(tc.plan)
			_, gen, bill, _, user := setupPaid(t, product, tc.plan)
			ent, err := bill.EffectiveEntitlement(context.Background(), user)
			if err != nil {
				t.Fatal(err)
			}
			if ent.MaxTracks == nil || *ent.MaxTracks != tc.tracks {
				t.Fatalf("max tracks %+v", ent.MaxTracks)
			}
			consumeMode(t, gen, user, "wav", songPrompt, nil, tc.songs)
			assertRejected(t, gen, user, "stems", songPrompt, nil, usage.MeterSong)
			consumeMode(t, gen, user, "midi", songPrompt, nil, tc.midi)
			assertRejected(t, gen, user, "midi", songPrompt, nil, usage.MeterMidi)
			consumeMode(t, gen, user, "midi", editPrompt, editTracks, tc.edits)
			assertRejected(t, gen, user, "midi", editPrompt, editTracks, usage.MeterEdit)
		})
	}
}

func TestFailedGenerationDoesNotConsume(t *testing.T) {
	usageSvc, gen, _, _, user := setupPaid(t, "pdt_hobby", domain.PlanHobby)
	ctx := context.Background()
	res, err := gen.Create(ctx, generations.CreateInput{
		UserID: user, Provider: "local", Prompt: "Create a chill lo-fi beat", GenerationMode: "wav",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := gen.Fail(ctx, user, res.Job.ID, "provider_failed"); err != nil {
		t.Fatal(err)
	}
	bal, _ := usageSvc.Balance(ctx, user)
	if bal.GenerationAvailable != 50 || bal.GenerationReserved != 0 {
		t.Fatalf("failure consumed a song %+v", bal)
	}
	res, err = gen.Create(ctx, generations.CreateInput{
		UserID: user, Provider: "local", Prompt: "Create a chill lo-fi beat", GenerationMode: "midi",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := gen.Complete(ctx, user, res.Job.ID); err != nil {
		t.Fatal(err)
	}
	bal, _ = usageSvc.Balance(ctx, user)
	if bal.MidiAvailable != 99 || bal.GenerationAvailable != 50 {
		t.Fatalf("success should consume exactly one midi %+v", bal)
	}
}

func TestConcurrentRequestsCannotOverspend(t *testing.T) {
	_, gen, _, _, user := setupPaid(t, "pdt_hobby", domain.PlanHobby)
	ctx := context.Background()
	consumeMode(t, gen, user, "wav", "Create a chill lo-fi beat", nil, 49)
	var wg sync.WaitGroup
	var mu sync.Mutex
	okCount := 0
	failCount := 0
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res, err := gen.Create(ctx, generations.CreateInput{
				UserID: user, Provider: "local", Prompt: "Create a chill lo-fi beat", GenerationMode: "wav",
			})
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				if usage.IsInsufficient(err) {
					failCount++
					return
				}
				t.Errorf("create: %v", err)
				return
			}
			if err := gen.Complete(ctx, user, res.Job.ID); err != nil {
				t.Errorf("complete: %v", err)
				return
			}
			okCount++
		}()
	}
	wg.Wait()
	if okCount != 1 || failCount != 1 {
		t.Fatalf("ok=%d fail=%d", okCount, failCount)
	}
}

func TestLegacyLabelPlanMapsToProducer(t *testing.T) {
	usageSvc, _, bill, _, user := setupPaid(t, "pdt_old_label", domain.PlanLabel)
	ent, err := bill.EffectiveEntitlement(context.Background(), user)
	if err != nil {
		t.Fatal(err)
	}
	if ent.PlanID != domain.PlanProducer || ent.GenerationLimit != 250 || ent.MidiGenerationLimit != 750 || ent.EditLimit != 4000 {
		t.Fatalf("%+v", ent)
	}
	if ent.MaxTracks == nil || *ent.MaxTracks != 64 {
		t.Fatalf("tracks %+v", ent.MaxTracks)
	}
	bal, _ := usageSvc.Balance(context.Background(), user)
	if bal.GenerationAvailable != 250 {
		t.Fatalf("%+v", bal)
	}
}

func TestUnmappedProductIsNotAssigned(t *testing.T) {
	_, _, bill, _, user := setupPaid(t, "pdt_hobby", domain.PlanHobby)
	err := bill.PersistSubscription(context.Background(), user, billing.DodoSubscription{
		SubscriptionID: "sub-unknown",
		ProductID:      "pdt_unknown",
		Status:         "active",
	})
	if err == nil {
		t.Fatal("expected unmapped product error")
	}
}
