package postgres_test

import (
	"context"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/postgres"
	"github.com/Supsource/Melodex/backend/internal/store"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

func testDB(t *testing.T) (*postgres.Pool, context.Context) {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set; refusing DATABASE_URL fallback so hosted databases are not mutated")
	}
	if hostedDatabaseURL(url) {
		t.Skip("refusing hosted Supabase URL; use a disposable local Postgres")
	}
	ctx := context.Background()
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		t.Skip(err)
	}
	if err := pool.ApplyMigrations(ctx); err != nil {
		t.Fatal(err)
	}
	return pool, ctx
}

func hostedDatabaseURL(raw string) bool {
	lower := strings.ToLower(raw)
	return strings.Contains(lower, "supabase.co") || strings.Contains(lower, "supabase.com")
}

func hobbyBilling(db *postgres.Store) *billing.Service {
	return billing.New(db, usage.New(db), billing.ProductMap{"pdt_hobby": domain.PlanHobby})
}

func insertJob(t *testing.T, ctx context.Context, db *postgres.Store, user, job uuid.UUID, meter string) {
	t.Helper()
	if err := db.InsertGeneration(ctx, store.GenerationJob{
		ID:         job,
		UserID:     user,
		Kind:       "test",
		Status:     "reserved",
		Provider:   "local",
		CreditCost: 1,
		Meter:      meter,
	}); err != nil {
		t.Fatal(err)
	}
}

func grantPeriodCount(t *testing.T, ctx context.Context, pool *postgres.Pool, user uuid.UUID) int {
	t.Helper()
	var n int
	if err := pool.DB().QueryRow(ctx, `
		SELECT count(*) FROM credit_transactions WHERE user_id = $1 AND type = 'grant_period'`, user).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestPostgresCreditsAndJobs(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, billing.ProductMap{"pdt_hobby": domain.PlanHobby})
	gen := generations.New(db, usageSvc, bill, nil)
	user := uuid.New()
	end := time.Now().Add(48 * time.Hour)
	if err := bill.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_" + user.String(),
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end,
		CustomerID:      "cus_" + user.String(),
	}); err != nil {
		t.Fatal(err)
	}
	res, err := gen.Create(ctx, generations.CreateInput{UserID: user, Provider: "local", Prompt: "Create a chill lo-fi beat at 85 BPM"})
	if err != nil {
		t.Fatal(err)
	}
	if err := gen.Complete(ctx, user, res.Job.ID); err != nil {
		t.Fatal(err)
	}
}

func TestPostgresPeriodSyncIdempotent(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	user := uuid.New()
	if err := db.EnsureUser(ctx, user); err != nil {
		t.Fatal(err)
	}
	start, end := usage.UTCMonthBounds(time.Now().UTC())
	first, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, start, end, nil, time.Now().UTC())
	if err != nil {
		t.Fatal(err)
	}
	if first.GenerationAvailable != 10 || first.EditAvailable != 30 {
		t.Fatalf("%+v", first)
	}
	second, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, start, end, nil, time.Now().UTC())
	if err != nil {
		t.Fatal(err)
	}
	if second.GenerationAvailable != 10 || second.LifetimeGranted != first.LifetimeGranted {
		t.Fatalf("double grant %+v vs %+v", second, first)
	}
	if grantPeriodCount(t, ctx, pool, user) != 2 {
		t.Fatalf("expected one generation grant and one edit grant, got %d", grantPeriodCount(t, ctx, pool, user))
	}
}

func TestPostgresPeriodSyncZerosReservations(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	usageSvc := usage.New(db)
	user := uuid.New()
	if err := db.EnsureUser(ctx, user); err != nil {
		t.Fatal(err)
	}
	sept := time.Date(2026, 9, 15, 12, 0, 0, 0, time.UTC)
	start, end := usage.UTCMonthBounds(sept)
	if _, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, start, end, nil, sept); err != nil {
		t.Fatal(err)
	}
	job := uuid.New()
	insertJob(t, ctx, db, user, job, string(usage.MeterGeneration))
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		return usageSvc.Reserve(ctx, user, job, usage.MeterGeneration, "reserve:"+job.String())
	}); err != nil {
		t.Fatal(err)
	}
	oct := time.Date(2026, 10, 2, 0, 0, 0, 0, time.UTC)
	os, oe := usage.UTCMonthBounds(oct)
	acct, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, os, oe, nil, oct)
	if err != nil {
		t.Fatal(err)
	}
	if acct.GenerationReserved != 0 || acct.EditReserved != 0 {
		t.Fatalf("reserved %+v", acct)
	}
	if acct.GenerationAvailable != 10 || acct.EditAvailable != 30 {
		t.Fatalf("available %+v", acct)
	}
	again, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, os, oe, nil, oct)
	if err != nil {
		t.Fatal(err)
	}
	if again.LifetimeGranted != acct.LifetimeGranted {
		t.Fatalf("october grant not idempotent %+v vs %+v", again, acct)
	}
}

func TestPostgresFreeMonthRollover(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	usageSvc := usage.New(db)
	user := uuid.New()
	if err := db.EnsureUser(ctx, user); err != nil {
		t.Fatal(err)
	}
	prev := time.Date(2026, 8, 20, 12, 0, 0, 0, time.UTC)
	start, end := usage.UTCMonthBounds(prev)
	if _, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, start, end, nil, prev); err != nil {
		t.Fatal(err)
	}
	genJob := uuid.New()
	editJob := uuid.New()
	insertJob(t, ctx, db, user, genJob, string(usage.MeterGeneration))
	insertJob(t, ctx, db, user, editJob, string(usage.MeterEdit))
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		if err := usageSvc.Reserve(ctx, user, genJob, usage.MeterGeneration, "reserve:"+genJob.String()); err != nil {
			return err
		}
		if err := usageSvc.Commit(ctx, user, genJob, usage.MeterGeneration, "commit:"+genJob.String()); err != nil {
			return err
		}
		if err := usageSvc.Reserve(ctx, user, editJob, usage.MeterEdit, "reserve:"+editJob.String()); err != nil {
			return err
		}
		return usageSvc.Commit(ctx, user, editJob, usage.MeterEdit, "commit:"+editJob.String())
	}); err != nil {
		t.Fatal(err)
	}
	before, err := db.GetCreditAccount(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if before.GenerationAvailable != 9 || before.EditAvailable != 29 {
		t.Fatalf("pre-rollover leftover %+v", before)
	}
	sept := time.Date(2026, 9, 2, 8, 0, 0, 0, time.UTC)
	os, oe := usage.UTCMonthBounds(sept)
	acct, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, os, oe, nil, sept)
	if err != nil {
		t.Fatal(err)
	}
	if acct.GenerationAvailable != 10 || acct.EditAvailable != 30 {
		t.Fatalf("UTC month rollover must set both meters atomically %+v", acct)
	}
	if acct.GenerationReserved != 0 || acct.EditReserved != 0 {
		t.Fatalf("rollover must zero reservations %+v", acct)
	}
	if acct.LifetimeGranted != before.LifetimeGranted+40 {
		t.Fatalf("rollover lifetime %+v vs %+v", acct, before)
	}
}

func TestPostgresPaidRenewalResets(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	usageSvc := usage.New(db)
	bill := hobbyBilling(db)
	user := uuid.New()
	end1 := time.Now().UTC().Add(24 * time.Hour)
	if err := bill.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_r_" + user.String(),
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end1,
		CustomerID:      "cus_r_" + user.String(),
	}); err != nil {
		t.Fatal(err)
	}
	genJob := uuid.New()
	editJob := uuid.New()
	insertJob(t, ctx, db, user, genJob, string(usage.MeterGeneration))
	insertJob(t, ctx, db, user, editJob, string(usage.MeterEdit))
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		if err := usageSvc.Reserve(ctx, user, genJob, usage.MeterGeneration, "reserve:"+genJob.String()); err != nil {
			return err
		}
		if err := usageSvc.Commit(ctx, user, genJob, usage.MeterGeneration, "commit:"+genJob.String()); err != nil {
			return err
		}
		if err := usageSvc.Reserve(ctx, user, editJob, usage.MeterEdit, "reserve:"+editJob.String()); err != nil {
			return err
		}
		return usageSvc.Commit(ctx, user, editJob, usage.MeterEdit, "commit:"+editJob.String())
	}); err != nil {
		t.Fatal(err)
	}
	end2 := end1.Add(30 * 24 * time.Hour)
	if err := bill.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_r_" + user.String(),
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end2,
		CustomerID:      "cus_r_" + user.String(),
	}); err != nil {
		t.Fatal(err)
	}
	bal, err := usageSvc.Balance(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if bal.GenerationAvailable != 50 || bal.EditAvailable != 100 {
		t.Fatalf("paid renewal should reset both meters %+v", bal)
	}
	if bal.GenerationReserved != 0 || bal.EditReserved != 0 {
		t.Fatalf("renewal must zero reservations %+v", bal)
	}
}

func TestPostgresFreeToPaidUpgrade(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	usageSvc := usage.New(db)
	bill := hobbyBilling(db)
	user := uuid.New()
	ent, err := bill.EffectiveEntitlement(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if ent.PlanID != domain.PlanFree || ent.GenerationsRemaining != 10 || ent.EditsRemaining != 30 {
		t.Fatalf("free start %+v", ent)
	}
	job := uuid.New()
	insertJob(t, ctx, db, user, job, string(usage.MeterGeneration))
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		if err := usageSvc.Reserve(ctx, user, job, usage.MeterGeneration, "reserve:"+job.String()); err != nil {
			return err
		}
		return usageSvc.Commit(ctx, user, job, usage.MeterGeneration, "commit:"+job.String())
	}); err != nil {
		t.Fatal(err)
	}
	end := time.Now().UTC().Add(20 * 24 * time.Hour)
	if err := bill.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:  "sub_up_" + user.String(),
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end,
		CustomerID:      "cus_up_" + user.String(),
	}); err != nil {
		t.Fatal(err)
	}
	ent, err = bill.EffectiveEntitlement(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if !ent.Entitled || ent.PlanID != domain.PlanHobby {
		t.Fatalf("upgrade entitlement %+v", ent)
	}
	if ent.GenerationsRemaining != 50 || ent.EditsRemaining != 100 {
		t.Fatalf("upgrade should grant full paid limits, not leftover free %+v", ent)
	}
}

func TestPostgresPaidToFree(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	bill := hobbyBilling(db)
	user := uuid.New()
	end := time.Now().UTC().Add(24 * time.Hour)
	if err := bill.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:          "sub_c_" + user.String(),
		ProductID:               "pdt_hobby",
		Status:                  "cancelled",
		CancelAtNextBillingDate: true,
		NextBillingDate:         &end,
		CustomerID:              "cus_c_" + user.String(),
	}); err != nil {
		t.Fatal(err)
	}
	ent, err := bill.EffectiveEntitlement(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if !ent.Entitled || ent.PlanID != domain.PlanHobby || ent.GenerationsRemaining != 50 || ent.EditsRemaining != 100 {
		t.Fatalf("should keep paid meters in period %+v", ent)
	}
	past := time.Now().UTC().Add(-time.Hour)
	if err := bill.PersistSubscription(ctx, user, billing.DodoSubscription{
		SubscriptionID:          "sub_c_" + user.String(),
		ProductID:               "pdt_hobby",
		Status:                  "cancelled",
		CancelAtNextBillingDate: true,
		NextBillingDate:         &past,
		CustomerID:              "cus_c_" + user.String(),
	}); err != nil {
		t.Fatal(err)
	}
	ent, err = bill.EffectiveEntitlement(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if ent.Entitled || ent.PlanID != domain.PlanFree {
		t.Fatalf("should be free after period %+v", ent)
	}
	if ent.GenerationsRemaining != 10 || ent.EditsRemaining != 30 {
		t.Fatalf("paid → free must reset both meters atomically %+v", ent)
	}
}

func TestPostgresConcurrentPeriodSync(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	user := uuid.New()
	if err := db.EnsureUser(ctx, user); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 11, 5, 12, 0, 0, 0, time.UTC)
	start, end := usage.UTCMonthBounds(now)
	const n = 8
	errCh := make(chan error, n)
	var wg sync.WaitGroup
	wg.Add(n)
	for i := 0; i < n; i++ {
		go func() {
			defer wg.Done()
			_, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, start, end, nil, now)
			errCh <- err
		}()
	}
	wg.Wait()
	close(errCh)
	for err := range errCh {
		if err != nil {
			t.Fatal(err)
		}
	}
	acct, err := db.GetCreditAccount(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if acct.GenerationAvailable != 10 || acct.EditAvailable != 30 {
		t.Fatalf("concurrent sync balances %+v", acct)
	}
	if acct.LifetimeGranted != 40 {
		t.Fatalf("concurrent sync double-granted lifetime=%d", acct.LifetimeGranted)
	}
	if got := grantPeriodCount(t, ctx, pool, user); got != 2 {
		t.Fatalf("concurrent sync grant rows=%d", got)
	}
}

func TestPostgresReapplyMigrationsDoesNotResetBalances(t *testing.T) {
	pool, ctx := testDB(t)
	defer pool.Close()
	db := postgres.NewStore(pool.DB())
	usageSvc := usage.New(db)
	user := uuid.New()
	if err := db.EnsureUser(ctx, user); err != nil {
		t.Fatal(err)
	}
	start, end := usage.UTCMonthBounds(time.Now().UTC())
	if _, err := db.SyncUsagePeriod(ctx, user, domain.PlanFree, start, end, nil, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	job := uuid.New()
	insertJob(t, ctx, db, user, job, string(usage.MeterGeneration))
	if err := db.WithTx(ctx, func(ctx context.Context) error {
		if err := usageSvc.Reserve(ctx, user, job, usage.MeterGeneration, "reserve:"+job.String()); err != nil {
			return err
		}
		return usageSvc.Commit(ctx, user, job, usage.MeterGeneration, "commit:"+job.String())
	}); err != nil {
		t.Fatal(err)
	}
	before, err := db.GetCreditAccount(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if before.GenerationAvailable != 9 || before.EditAvailable != 30 {
		t.Fatalf("setup %+v", before)
	}
	if err := pool.ApplyMigrations(ctx); err != nil {
		t.Fatal(err)
	}
	after, err := db.GetCreditAccount(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	if after.GenerationAvailable != before.GenerationAvailable || after.EditAvailable != before.EditAvailable || after.LifetimeGranted != before.LifetimeGranted {
		t.Fatalf("re-applying migrations must not reset balances %+v vs %+v", after, before)
	}
}
