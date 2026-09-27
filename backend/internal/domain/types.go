package domain

import "time"

type PlanID string

const (
	PlanFree     PlanID = "free"
	PlanHobby    PlanID = "hobby"
	PlanCreator  PlanID = "creator"
	PlanProducer PlanID = "producer"
	// PlanLabel is the previous id for Producer. CanonicalPlanID maps it.
	PlanLabel PlanID = "label"
)

func CanonicalPlanID(id PlanID) PlanID {
	if id == PlanLabel {
		return PlanProducer
	}
	return id
}

func (p PlanID) Paid() bool {
	p = CanonicalPlanID(p)
	return p == PlanHobby || p == PlanCreator || p == PlanProducer
}

type Plan struct {
	ID                 PlanID
	Label              string
	Active             bool
	DodoProductID      string
	MonthlyCredits     int
	MonthlyGenerations int
	MonthlyMidi        int
	MonthlyEdits       int
	MaxTracks          *int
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
	PlanID                   PlanID        `json:"planId"`
	Entitled                 bool          `json:"entitled"`
	Status                   BillingStatus `json:"status"`
	CurrentPeriodStart       *time.Time    `json:"currentPeriodStart,omitempty"`
	CurrentPeriodEnd         *time.Time    `json:"currentPeriodEnd"`
	CancelAtPeriodEnd        bool          `json:"cancelAtPeriodEnd"`
	MonthlyCredits           int           `json:"monthlyCredits,omitempty"`
	CreditsAvailable         int64         `json:"creditsAvailable,omitempty"`
	CreditsReserved          int64         `json:"creditsReserved,omitempty"`
	GenerationLimit          int           `json:"generationLimit"`
	MidiGenerationLimit      int           `json:"midiGenerationLimit"`
	EditLimit                int           `json:"editLimit"`
	MaxTracks                *int          `json:"maxTracks"`
	GenerationsUsed          int64         `json:"generationsUsed"`
	GenerationsRemaining     int64         `json:"generationsRemaining"`
	GenerationsReserved      int64         `json:"generationsReserved"`
	MidiGenerationsUsed      int64         `json:"midiGenerationsUsed"`
	MidiGenerationsRemaining int64         `json:"midiGenerationsRemaining"`
	MidiGenerationsReserved  int64         `json:"midiGenerationsReserved"`
	EditsUsed                int64         `json:"editsUsed"`
	EditsRemaining           int64         `json:"editsRemaining"`
	EditsReserved            int64         `json:"editsReserved"`
}

func FreeEntitlement() Entitlement {
	return Entitlement{
		PlanID:              PlanFree,
		Entitled:            false,
		Status:              StatusNone,
		GenerationLimit:     Catalog[PlanFree].Generations,
		MidiGenerationLimit: Catalog[PlanFree].MidiGenerations,
		EditLimit:           Catalog[PlanFree].Edits,
		MaxTracks:           Catalog[PlanFree].MaxTracks,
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
	Generations     int
	MidiGenerations int
	Edits           int
	MaxTracks       *int
	PriceUSD        int
	Label           string
	CommercialUse   bool
	PriorityAI      bool
}

// Catalog is the product source of truth for allowances.
// Generations is AI Audio Generations (stored meter song / generation).
// MidiGenerations is MIDI Generations. Edits is AI MIDI Edits.
// SQL plans rows must match. Product names: audio_generations, midi_generations, midi_edits.
var Catalog = map[PlanID]PlanLimits{
	PlanFree:     {Generations: 2, MidiGenerations: 5, Edits: 20, PriceUSD: 0, Label: "Free"},
	PlanHobby:    {Generations: 10, MidiGenerations: 30, Edits: 100, PriceUSD: 9, Label: "Hobby", CommercialUse: true},
	PlanCreator:  {Generations: 30, MidiGenerations: 100, Edits: 200, PriceUSD: 19, Label: "Creator", CommercialUse: true, PriorityAI: true},
	PlanProducer: {Generations: 60, MidiGenerations: 200, Edits: 500, PriceUSD: 39, Label: "Producer", CommercialUse: true, PriorityAI: true},
}
