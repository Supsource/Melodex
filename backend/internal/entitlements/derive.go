package entitlements

import (
	"time"

	"github.com/Supsource/Melodex/backend/internal/domain"
)

type Input struct {
	PlanID                  domain.PlanID
	DodoStatus              domain.DodoSubscriptionStatus
	CancelAtNextBillingDate bool
	CurrentPeriodEnd        *time.Time
}

func periodOpen(end *time.Time, now time.Time) bool {
	if end == nil {
		return false
	}
	return end.After(now)
}

// Derive matches webapps/melodex-web/lib/billing/entitlements.ts.
func Derive(input *Input, now time.Time) domain.Entitlement {
	if input == nil || input.PlanID == "" || domain.CanonicalPlanID(input.PlanID) == domain.PlanFree {
		return domain.FreeEntitlement()
	}
	planID := domain.CanonicalPlanID(input.PlanID)

	if input.DodoStatus == domain.DodoOnHold || input.DodoStatus == domain.DodoPaused || input.DodoStatus == domain.DodoFailed {
		return domain.Entitlement{
			PlanID:            domain.PlanFree,
			Entitled:          false,
			Status:            domain.StatusPastDue,
			CurrentPeriodEnd:  input.CurrentPeriodEnd,
			CancelAtPeriodEnd: input.CancelAtNextBillingDate,
		}
	}

	if input.DodoStatus == domain.DodoExpired {
		return domain.Entitlement{
			PlanID:           domain.PlanFree,
			Entitled:         false,
			Status:           domain.StatusExpired,
			CurrentPeriodEnd: input.CurrentPeriodEnd,
		}
	}

	if input.DodoStatus == domain.DodoPending {
		return domain.FreeEntitlement()
	}

	within := periodOpen(input.CurrentPeriodEnd, now)

	if input.DodoStatus == domain.DodoCancelled {
		if within {
			return domain.Entitlement{
				PlanID:            planID,
				Entitled:          true,
				Status:            domain.StatusCanceling,
				CurrentPeriodEnd:  input.CurrentPeriodEnd,
				CancelAtPeriodEnd: true,
			}
		}
		return domain.Entitlement{
			PlanID:            domain.PlanFree,
			Entitled:          false,
			Status:            domain.StatusCancelled,
			CurrentPeriodEnd:  input.CurrentPeriodEnd,
			CancelAtPeriodEnd: true,
		}
	}

	if input.DodoStatus == domain.DodoActive {
		if !within {
			return domain.Entitlement{
				PlanID:            domain.PlanFree,
				Entitled:          false,
				Status:            domain.StatusExpired,
				CurrentPeriodEnd:  input.CurrentPeriodEnd,
				CancelAtPeriodEnd: input.CancelAtNextBillingDate,
			}
		}
		if input.CancelAtNextBillingDate {
			return domain.Entitlement{
				PlanID:            planID,
				Entitled:          true,
				Status:            domain.StatusCanceling,
				CurrentPeriodEnd:  input.CurrentPeriodEnd,
				CancelAtPeriodEnd: true,
			}
		}
		return domain.Entitlement{
			PlanID:           planID,
			Entitled:         true,
			Status:           domain.StatusActive,
			CurrentPeriodEnd: input.CurrentPeriodEnd,
		}
	}

	return domain.FreeEntitlement()
}
