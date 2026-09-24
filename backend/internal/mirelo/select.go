package mirelo

import (
	"sort"
	"strings"
)

type rawNote struct {
	Pitch      float64 `json:"pitch"`
	Start      float64 `json:"start"`
	End        float64 `json:"end"`
	Instrument string  `json:"instrument"`
	Velocity   float64 `json:"velocity"`
}

type Note struct {
	Pitch    float64 `json:"pitch"`
	Start    float64 `json:"start"`
	End      float64 `json:"end"`
	Velocity float64 `json:"velocity"`
}

func normalizeInstrumentLabel(label string) string {
	return strings.ToLower(strings.TrimSpace(strings.ReplaceAll(label, "-", "_")))
}

func isVocal(label string) bool {
	n := normalizeInstrumentLabel(label)
	switch n {
	case "voice", "vocal", "vocals":
		return true
	}
	return strings.Contains(n, "vocal")
}

// ArrangementPart is one labeled instrument group from a mixed transcription.
// Vocal groups are omitted. Unrecognized labels are kept so the client can
// refuse to invent a Melodex instrument for them.
type ArrangementPart struct {
	Instrument string `json:"instrument"`
	Notes      []Note `json:"notes"`
}

func ArrangementParts(notes []rawNote) []ArrangementPart {
	groups := groupByInstrument(notes)
	keys := make([]string, 0, len(groups))
	for key := range groups {
		if isVocal(key) {
			continue
		}
		keys = append(keys, key)
	}
	sort.Strings(keys)
	out := make([]ArrangementPart, 0, len(keys))
	for _, key := range keys {
		out = append(out, ArrangementPart{
			Instrument: key,
			Notes:      toPublicNotes(groups[key]),
		})
	}
	return out
}

func isDrumOrVocal(label string) bool {
	n := normalizeInstrumentLabel(label)
	switch n {
	case "drums", "drum", "voice", "vocal", "vocals", "timpani", "chromatic_percussion":
		return true
	}
	return strings.Contains(n, "drum") || strings.Contains(n, "vocal") || n == "voice"
}

func hintAliases(hint string) []string {
	switch strings.TrimSpace(hint) {
	case "electric_bass":
		return []string{"electric_bass", "acoustic_bass", "bass"}
	case "synth_lead":
		return []string{"synth_lead"}
	case "piano":
		return []string{"acoustic_piano", "electric_piano", "piano"}
	case "pluck":
		return []string{"pluck"}
	default:
		if hint != "" {
			return []string{hint}
		}
		return nil
	}
}

func requestInstrumentsForHint(hint string) []string {
	switch strings.TrimSpace(hint) {
	case "electric_bass":
		if IsDocumentedInstrument("electric_bass") {
			return []string{"electric_bass"}
		}
	case "synth_lead":
		if IsDocumentedInstrument("synth_lead") {
			return []string{"synth_lead"}
		}
	case "piano":
		if IsDocumentedInstrument("acoustic_piano") {
			return []string{"acoustic_piano"}
		}
	}
	return nil
}

func matchesHint(label, hint string) bool {
	n := normalizeInstrumentLabel(label)
	if n == "" {
		return false
	}
	for _, alias := range hintAliases(hint) {
		a := normalizeInstrumentLabel(alias)
		if n == a || strings.Contains(n, a) || strings.Contains(a, n) {
			return true
		}
	}
	return false
}

func validNote(n rawNote) bool {
	if n.Pitch < 0 || n.Pitch > 127 {
		return false
	}
	if n.End <= n.Start {
		return false
	}
	if n.Velocity < 0 {
		return false
	}
	return true
}

func noteDuration(n rawNote) float64 {
	if n.End > n.Start {
		return n.End - n.Start
	}
	return 0
}

func groupByInstrument(notes []rawNote) map[string][]rawNote {
	groups := map[string][]rawNote{}
	for _, n := range notes {
		if !validNote(n) {
			continue
		}
		key := normalizeInstrumentLabel(n.Instrument)
		if key == "" {
			key = "unknown"
		}
		groups[key] = append(groups[key], n)
	}
	return groups
}

func densestPart(groups map[string][]rawNote) (string, []rawNote) {
	bestKey := ""
	var best []rawNote
	bestCount := -1
	bestDur := -1.0
	for key, part := range groups {
		if isDrumOrVocal(key) {
			continue
		}
		dur := 0.0
		for _, n := range part {
			dur += noteDuration(n)
		}
		if len(part) > bestCount || (len(part) == bestCount && dur > bestDur) {
			bestKey = key
			best = part
			bestCount = len(part)
			bestDur = dur
		}
	}
	return bestKey, best
}

// SelectPart prefers the requested instrument hint, else the only non-drum/non-vocal
// part, else the densest remaining non-drum/non-vocal part.
func SelectPart(notes []rawNote, hint string) (selected []rawNote, part string, ok bool) {
	groups := groupByInstrument(notes)
	if len(groups) == 0 {
		return nil, "", false
	}
	if strings.TrimSpace(hint) != "" {
		var matched []rawNote
		matchedKey := ""
		for key, partNotes := range groups {
			if isDrumOrVocal(key) {
				continue
			}
			if matchesHint(key, hint) {
				matched = append(matched, partNotes...)
				if matchedKey == "" {
					matchedKey = key
				}
			}
		}
		if len(matched) > 0 {
			return matched, matchedKey, true
		}
	}
	var eligible []string
	for key := range groups {
		if !isDrumOrVocal(key) {
			eligible = append(eligible, key)
		}
	}
	if len(eligible) == 1 {
		key := eligible[0]
		return groups[key], key, true
	}
	key, partNotes := densestPart(groups)
	if len(partNotes) == 0 {
		return nil, "", false
	}
	return partNotes, key, true
}

func toPublicNotes(notes []rawNote) []Note {
	out := make([]Note, 0, len(notes))
	for _, n := range notes {
		out = append(out, Note{
			Pitch:    n.Pitch,
			Start:    n.Start,
			End:      n.End,
			Velocity: n.Velocity,
		})
	}
	return out
}
