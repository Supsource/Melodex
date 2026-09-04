package postgres_test

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/credits"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/postgres"
)

func TestPostgresCreditsAndJobs(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		url = os.Getenv("DATABASE_URL")
	}
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		t.Skip(err)
	}
	defer pool.Close()
	if err := pool.ApplyMigrations(ctx); err != nil {
		t.Fatal(err)
	}
	db := postgres.NewStore(pool.DB())
	creditSvc := credits.New(db)
	bill := billing.New(db, creditSvc, billing.ProductMap{"pdt_hobby": domain.PlanHobby})
	gen := generations.New(db, creditSvc, bill, nil)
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
	res, err := gen.Create(ctx, generations.CreateInput{UserID: user, Provider: "local"})
	if err != nil {
		t.Fatal(err)
	}
	if err := gen.Complete(ctx, user, res.Job.ID); err != nil {
		t.Fatal(err)
	}
}
