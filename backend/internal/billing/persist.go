package billing

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/credits"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/entitlements"
	"github.com/Supsource/Melodex/backend/internal/store"
)

type ProductMap map[string]domain.PlanID

type Service struct {
	db       store.Store
	credits  *credits.Service
	products ProductMap
	now      func() time.Time
}

func New(db store.Store, creditsSvc *credits.Service, products ProductMap) *Service {
	return &Service{db: db, credits: creditsSvc, products: products, now: time.Now}
}

func (s *Service) PlanIDFromProduct(productID string) domain.PlanID {
	if s.products != nil {
		if p, ok := s.products[productID]; ok {
			return p
		}
	}
	return domain.PlanFree
}

type DodoSubscription struct {
	SubscriptionID          string
	ProductID               string
	Status                  string
	CancelAtNextBillingDate bool
	NextBillingDate         *time.Time
	PreviousBillingDate     *time.Time
	CustomerID              string
	Metadata                map[string]string
}

func (s *Service) ResolveUserID(ctx context.Context, meta map[string]string, dodoCustomerID string) (uuid.UUID, error) {
	if meta != nil {
		if raw := strings.TrimSpace(meta["melodex_user_id"]); raw != "" {
			id, err := uuid.Parse(raw)
			if err == nil {
				return id, nil
			}
		}
	}
	if dodoCustomerID == "" {
		return uuid.Nil, store.ErrNotFound
	}
	id, ok, err := s.db.UserByDodoCustomer(ctx, dodoCustomerID)
	if err != nil {
		return uuid.Nil, err
	}
	if !ok {
		return uuid.Nil, store.ErrNotFound
	}
	return id, nil
}

func (s *Service) PersistSubscription(ctx context.Context, userID uuid.UUID, sub DodoSubscription) error {
	planID := s.PlanIDFromProduct(sub.ProductID)
	snap := entitlements.Derive(&entitlements.Input{
		PlanID:                  planID,
		DodoStatus:              domain.ParseDodoStatus(sub.Status),
		CancelAtNextBillingDate: sub.CancelAtNextBillingDate,
		CurrentPeriodEnd:        sub.NextBillingDate,
	}, s.now())

	return s.db.WithTx(ctx, func(ctx context.Context) error {
		if err := s.db.EnsureUser(ctx, userID); err != nil {
			return err
		}
		if sub.CustomerID != "" {
			if err := s.db.UpsertCustomer(ctx, userID, sub.CustomerID); err != nil {
				return err
			}
		}
		rowID, err := s.db.UpsertSubscription(ctx, store.SubscriptionRow{
			UserID:              userID,
			DodoSubscriptionID:  sub.SubscriptionID,
			DodoProductID:       sub.ProductID,
			PlanID:              planID,
			DodoStatus:          sub.Status,
			CancelAtNextBilling: sub.CancelAtNextBillingDate,
			CurrentPeriodStart:  sub.PreviousBillingDate,
			CurrentPeriodEnd:    sub.NextBillingDate,
			IsEntitling:         false,
		})
		if err != nil {
			return err
		}
		if err := s.db.ClearEntitling(ctx, userID, rowID); err != nil {
			return err
		}
		if err := s.db.SetEntitling(ctx, rowID, snap.Entitled); err != nil {
			return err
		}
		var subPtr *uuid.UUID
		if snap.Entitled {
			subPtr = &rowID
		}
		if err := s.db.UpsertUserEntitlement(ctx, userID, subPtr, snap); err != nil {
			return err
		}
		if snap.Entitled && snap.CurrentPeriodEnd != nil {
			plan, err := s.db.GetPlan(ctx, snap.PlanID)
			if err != nil {
				return err
			}
			if plan.MonthlyCredits > 0 {
				key := fmt.Sprintf("grant:%s:%s:%s", userID, rowID, snap.CurrentPeriodEnd.UTC().Format(time.RFC3339))
				if err := s.credits.ApplyGrant(ctx, userID, rowID, int64(plan.MonthlyCredits), key); err != nil {
					return err
				}
			}
		}
		return nil
	})
}

func (s *Service) EffectiveEntitlement(ctx context.Context, userID uuid.UUID) (domain.Entitlement, error) {
	row, err := s.db.EntitlingSubscription(ctx, userID)
	if err != nil {
		return domain.Entitlement{}, err
	}
	var ent domain.Entitlement
	if row == nil {
		ent = domain.FreeEntitlement()
	} else {
		ent = entitlements.Derive(&entitlements.Input{
			PlanID:                  row.PlanID,
			DodoStatus:              domain.ParseDodoStatus(row.DodoStatus),
			CancelAtNextBillingDate: row.CancelAtNextBilling,
			CurrentPeriodEnd:        row.CurrentPeriodEnd,
		}, s.now())
	}
	if plan, err := s.db.GetPlan(ctx, ent.PlanID); err == nil {
		ent.MonthlyCredits = plan.MonthlyCredits
	}
	if err := s.db.EnsureCreditAccount(ctx, userID); err == nil {
		if acct, err := s.db.GetCreditAccount(ctx, userID); err == nil {
			ent.CreditsAvailable = acct.Available
			ent.CreditsReserved = acct.Reserved
		}
	}
	return ent, nil
}

func (s *Service) Customer(ctx context.Context, userID uuid.UUID) (string, bool, error) {
	return s.db.CustomerIDByUser(ctx, userID)
}

func (s *Service) SaveCustomer(ctx context.Context, userID uuid.UUID, dodoCustomerID string) error {
	return s.db.UpsertCustomer(ctx, userID, dodoCustomerID)
}

func (s *Service) ListUsage(ctx context.Context, userID uuid.UUID) ([]store.UsageEvent, error) {
	return s.db.ListUsage(ctx, userID, 50)
}

func (s *Service) RecordWebhook(ctx context.Context, webhookID, eventType string, payload []byte) (inserted bool, err error) {
	if len(payload) == 0 {
		payload = []byte(`{}`)
	}
	return s.db.InsertBillingEvent(ctx, webhookID, eventType, payload)
}
