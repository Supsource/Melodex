package domain

import "time"

type PlanID string

const (
	PlanFree    PlanID = "free"
	PlanHobby   PlanID = "hobby"
	PlanCreator PlanID = "creator"
	PlanLabel   PlanID = "label"
)

func (p PlanID) Paid() bool {
	return p == PlanHobby || p == PlanCreator || p == PlanLabel
}

type Plan struct {
	ID             PlanID
	Label          string
	Active         bool
	DodoProductID  string
	MonthlyCredits int
}

type BillingStatus string

const (
	StatusNone      BillingStatus = "none"
	StatusActive    BillingStatus = "active"
	StatusCanceling BillingStatus = "canceling"
	StatusPastDue   BillingStatus = "past_due"
	StatusExpired   BillingStatus = "expired"
	StatusCancelled BillingStatus = "cancelled"
)

type Entitlement struct {
	PlanID            PlanID        `json:"planId"`
	Entitled          bool          `json:"entitled"`
	Status            BillingStatus `json:"status"`
	CurrentPeriodEnd  *time.Time    `json:"currentPeriodEnd"`
	CancelAtPeriodEnd bool          `json:"cancelAtPeriodEnd"`
	MonthlyCredits    int           `json:"monthlyCredits"`
	CreditsAvailable  int64         `json:"creditsAvailable"`
	CreditsReserved   int64         `json:"creditsReserved"`
}

func FreeEntitlement() Entitlement {
	return Entitlement{
		PlanID:   PlanFree,
		Entitled: false,
		Status:   StatusNone,
	}
}

type DodoSubscriptionStatus string

const (
	DodoPending   DodoSubscriptionStatus = "pending"
	DodoActive    DodoSubscriptionStatus = "active"
	DodoOnHold    DodoSubscriptionStatus = "on_hold"
	DodoPaused    DodoSubscriptionStatus = "paused"
	DodoCancelled DodoSubscriptionStatus = "cancelled"
	DodoFailed    DodoSubscriptionStatus = "failed"
	DodoExpired   DodoSubscriptionStatus = "expired"
)

func ParseDodoStatus(raw string) DodoSubscriptionStatus {
	switch raw {
	case "pending", "active", "on_hold", "paused", "cancelled", "failed", "expired":
		return DodoSubscriptionStatus(raw)
	default:
		return DodoExpired
	}
}
