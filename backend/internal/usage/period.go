package usage

import (
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/domain"
)

func UTCMonthBounds(now time.Time) (start, end time.Time) {
	now = now.UTC()
	start = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	end = start.AddDate(0, 1, 0)
	return
}

func PeriodIdempotencyKey(userID uuid.UUID, planID domain.PlanID, subscriptionID *uuid.UUID, periodStart, periodEnd time.Time) string {
	if planID == domain.PlanFree || subscriptionID == nil {
		y, m, _ := periodStart.UTC().Date()
		return fmt.Sprintf("usage_period:%s:free:cal:%04d-%02d", userID.String(), y, int(m))
	}
	return fmt.Sprintf(
		"usage_period:%s:%s:%s:%s",
		userID.String(),
		planID,
		subscriptionID.String(),
		periodEnd.UTC().Truncate(time.Second).Format("2006-01-02T15:04:05Z"),
	)
}

func EditGrantKey(base string) string {
	return base + ":edit"
}

func MidiGrantKey(base string) string {
	return base + ":midi"
}

type PeriodInput struct {
	UserID         uuid.UUID
	PlanID         domain.PlanID
	PeriodStart    time.Time
	PeriodEnd      time.Time
	SubscriptionID *uuid.UUID
	Now            time.Time
}

func PeriodInputFromEntitlement(userID uuid.UUID, ent domain.Entitlement, subscriptionID *uuid.UUID, now time.Time) PeriodInput {
	now = now.UTC()
	if ent.Entitled && ent.PlanID.Paid() && ent.CurrentPeriodEnd != nil {
		start := now
		if ent.CurrentPeriodStart != nil {
			start = ent.CurrentPeriodStart.UTC()
		} else {
			start = ent.CurrentPeriodEnd.UTC().AddDate(0, -1, 0)
		}
		sub := subscriptionID
		return PeriodInput{
			UserID:         userID,
			PlanID:         ent.PlanID,
			PeriodStart:    start,
			PeriodEnd:      ent.CurrentPeriodEnd.UTC(),
			SubscriptionID: sub,
			Now:            now,
		}
	}
	start, end := UTCMonthBounds(now)
	return PeriodInput{
		UserID:      userID,
		PlanID:      domain.PlanFree,
		PeriodStart: start,
		PeriodEnd:   end,
		Now:         now,
	}
}
