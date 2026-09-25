package billing

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/entitlements"
	"github.com/Supsource/Melodex/backend/internal/store"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

type ProductMap map[string]domain.PlanID

type Service struct {
	db       store.Store
	usage    *usage.Service
	products ProductMap
	now      func() time.Time
}

func New(db store.Store, usageSvc *usage.Service, products ProductMap) *Service {
	return &Service{db: db, usage: usageSvc, products: products, now: time.Now}
}

func (s *Service) PlanIDFromProduct(productID string) (domain.PlanID, bool) {
	productID = strings.TrimSpace(productID)
	if productID == "" || s.products == nil {
		return "", false
	}
	p, ok := s.products[productID]
	if !ok || p == "" {
		return "", false
	}
	return domain.CanonicalPlanID(p), true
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
	planID, ok := s.PlanIDFromProduct(sub.ProductID)
	if !ok {
		slog.Error("unmapped dodo product; subscription not assigned a plan",
			"product_id", sub.ProductID,
			"subscription_id", sub.SubscriptionID,
			"user_id", userID.String(),
		)
		return fmt.Errorf("unmapped dodo product %s", sub.ProductID)
	}
	now := s.now()
	snap := entitlements.Derive(&entitlements.Input{
		PlanID:                  planID,
		DodoStatus:              domain.ParseDodoStatus(sub.Status),
		CancelAtNextBillingDate: sub.CancelAtNextBillingDate,
		CurrentPeriodEnd:        sub.NextBillingDate,
	}, now)
	snap.CurrentPeriodStart = sub.PreviousBillingDate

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
		if snap.Entitled {
			if err := s.db.ClearEntitling(ctx, userID, rowID); err != nil {
				return err
			}
			if err := s.db.SetEntitling(ctx, rowID, true); err != nil {
				return err
			}
		} else if err := s.db.SetEntitling(ctx, rowID, false); err != nil {
			return err
		}

		entitling, err := s.db.EntitlingSubscription(ctx, userID)
		if err != nil {
			return err
		}
		var subPtr *uuid.UUID
		if entitling != nil {
			snap = entitlements.Derive(&entitlements.Input{
				PlanID:                  entitling.PlanID,
				DodoStatus:              domain.ParseDodoStatus(entitling.DodoStatus),
				CancelAtNextBillingDate: entitling.CancelAtNextBilling,
				CurrentPeriodEnd:        entitling.CurrentPeriodEnd,
			}, now)
			snap.CurrentPeriodStart = entitling.CurrentPeriodStart
			id := entitling.ID
			subPtr = &id
		} else {
			snap = domain.FreeEntitlement()
			subPtr = nil
		}
		if err := s.db.UpsertUserEntitlement(ctx, userID, subPtr, snap); err != nil {
			return err
		}
		in := usage.PeriodInputFromEntitlement(userID, snap, subPtr, now)
		return s.usage.SyncPeriod(ctx, in)
	})
}

func (s *Service) EffectiveEntitlement(ctx context.Context, userID uuid.UUID) (domain.Entitlement, error) {
	row, err := s.db.EntitlingSubscription(ctx, userID)
	if err != nil {
		return domain.Entitlement{}, err
	}
	var ent domain.Entitlement
	var subID *uuid.UUID
	if row == nil {
		ent = domain.FreeEntitlement()
	} else {
		ent = entitlements.Derive(&entitlements.Input{
			PlanID:                  row.PlanID,
			DodoStatus:              domain.ParseDodoStatus(row.DodoStatus),
			CancelAtNextBillingDate: row.CancelAtNextBilling,
			CurrentPeriodEnd:        row.CurrentPeriodEnd,
		}, s.now())
		ent.CurrentPeriodStart = row.CurrentPeriodStart
		if ent.Entitled {
			id := row.ID
			subID = &id
		}
	}
	if err := s.usage.EnsureCurrentPeriod(ctx, userID, ent, subID); err != nil {
		return domain.Entitlement{}, err
	}
	plan, err := s.db.GetPlan(ctx, ent.PlanID)
	if err != nil {
		plan = domain.Plan{ID: ent.PlanID}
		if lim, ok := domain.Catalog[domain.CanonicalPlanID(ent.PlanID)]; ok {
			plan.MonthlyGenerations = lim.Generations
			plan.MonthlyMidi = lim.MidiGenerations
			plan.MonthlyEdits = lim.Edits
			plan.MaxTracks = lim.MaxTracks
		}
	}
	if err := s.db.EnsureCreditAccount(ctx, userID); err != nil {
		return domain.Entitlement{}, err
	}
	acct, err := s.db.GetCreditAccount(ctx, userID)
	if err != nil {
		return domain.Entitlement{}, err
	}
	return usage.FillEntitlement(ent, plan, acct), nil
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
