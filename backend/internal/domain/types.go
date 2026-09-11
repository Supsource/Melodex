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
	ID                  PlanID
	Label               string
	Active              bool
	DodoProductID       string
	MonthlyCredits      int
	MonthlyGenerations  int
	MonthlyEdits        int
	MaxTracks           *int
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
	PlanID               PlanID        `json:"planId"`
	Entitled             bool          `json:"entitled"`
	Status               BillingStatus `json:"status"`
	CurrentPeriodStart   *time.Time    `json:"currentPeriodStart,omitempty"`
	CurrentPeriodEnd     *time.Time    `json:"currentPeriodEnd"`
	CancelAtPeriodEnd    bool          `json:"cancelAtPeriodEnd"`
	MonthlyCredits       int           `json:"monthlyCredits,omitempty"`
	CreditsAvailable     int64         `json:"creditsAvailable,omitempty"`
	CreditsReserved      int64         `json:"creditsReserved,omitempty"`
	GenerationLimit      int           `json:"generationLimit"`
	EditLimit            int           `json:"editLimit"`
	MaxTracks            *int          `json:"maxTracks"`
	GenerationsUsed      int64         `json:"generationsUsed"`
	GenerationsRemaining int64         `json:"generationsRemaining"`
	GenerationsReserved  int64         `json:"generationsReserved"`
	EditsUsed            int64         `json:"editsUsed"`
	EditsRemaining       int64         `json:"editsRemaining"`
	EditsReserved        int64         `json:"editsReserved"`
}

func FreeEntitlement() Entitlement {
	return Entitlement{
		PlanID:          PlanFree,
		Entitled:        false,
		Status:          StatusNone,
		GenerationLimit: Catalog[PlanFree].Generations,
		EditLimit:       Catalog[PlanFree].Edits,
		MaxTracks:       Catalog[PlanFree].MaxTracks,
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

type PlanLimits struct {
	Generations int
	Edits       int
	MaxTracks   *int
	PriceUSD    int
	Label       string
}

func intPtr(v int) *int { return &v }

// Catalog is the product source of truth. SQL plans rows must match.
var Catalog = map[PlanID]PlanLimits{
	PlanFree:    {Generations: 10, Edits: 30, MaxTracks: intPtr(8), PriceUSD: 0, Label: "Free"},
	PlanHobby:   {Generations: 50, Edits: 100, MaxTracks: intPtr(15), PriceUSD: 15, Label: "Hobby"},
	PlanCreator: {Generations: 200, Edits: 500, MaxTracks: nil, PriceUSD: 35, Label: "Creator"},
	PlanLabel:   {Generations: 800, Edits: 1500, MaxTracks: nil, PriceUSD: 80, Label: "Label"},
}
