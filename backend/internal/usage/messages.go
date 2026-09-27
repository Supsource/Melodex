package usage

import "github.com/Supsource/Melodex/backend/internal/domain"

func AllowanceMessage(meter Meter, _ int, _ domain.PlanID) string {
	switch meter {
	case MeterMidi:
		return "You've used all your MIDI Generations for this month.\n\nUpgrade your plan to continue."
	case MeterEdit:
		return "You've used all your AI MIDI Edits for this month.\n\nUpgrade your plan to get more edits."
	default:
		return "You've used all your AI Audio Generations for this month.\n\nUpgrade your plan to get more."
	}
}

func limitFor(planID string, meter Meter) int {
	plan := domain.CanonicalPlanID(domain.PlanID(planID))
	lim, ok := domain.Catalog[plan]
	if !ok {
		lim = domain.Catalog[domain.PlanFree]
	}
	switch meter {
	case MeterMidi:
		return lim.MidiGenerations
	case MeterEdit:
		return lim.Edits
	default:
		return lim.Generations
	}
}
