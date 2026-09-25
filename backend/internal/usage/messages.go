package usage

import (
	"fmt"

	"github.com/Supsource/Melodex/backend/internal/domain"
)

func AllowanceMessage(meter Meter, limit int, plan domain.PlanID) string {
	if limit < 0 {
		limit = 0
	}
	free := plan == "" || domain.CanonicalPlanID(plan) == domain.PlanFree
	switch meter {
	case MeterMidi:
		if free {
			return fmt.Sprintf("You've used your %d MIDI generations for this month.\n\nUpgrade to keep generating.", limit)
		}
		return fmt.Sprintf("You've used all %d MIDI generations this month.\n\nUpgrade your plan to keep generating.", limit)
	case MeterEdit:
		if free {
			return fmt.Sprintf("You've used your %d AI MIDI edits for this month.\n\nUpgrade to keep editing.", limit)
		}
		return fmt.Sprintf("You've used all %d AI MIDI edits this month.\n\nUpgrade your plan to keep editing.", limit)
	default:
		if free {
			return fmt.Sprintf("You've used your %d AI song generations for this month.\n\nUpgrade to keep generating songs.", limit)
		}
		return fmt.Sprintf("You've used all %d AI song generations this month.\n\nUpgrade your plan to keep generating.", limit)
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
