package usage

type Meter string

const (
	MeterSong       Meter = "song"
	MeterMidi       Meter = "midi"
	MeterEdit       Meter = "edit"
	MeterGeneration       = MeterSong
)

type OperationType string

const (
	OpSongGeneration    OperationType = "song_generation"
	OpMidiGeneration    OperationType = "midi_generation"
	OpContentGeneration OperationType = "content_generation"
	OpProjectEdit       OperationType = "project_edit"
)

func MeterFor(op OperationType) Meter {
	switch op {
	case OpProjectEdit:
		return MeterEdit
	case OpMidiGeneration:
		return MeterMidi
	default:
		return MeterSong
	}
}

func isAudioMode(mode string) bool {
	switch mode {
	case "wav", "instrument_only", "instrument_vocals", "stems":
		return true
	default:
		return false
	}
}

// ResolveBilling picks the allowance from the operation itself.
// A client-supplied meter is ignored. Audio modes, including stems, are one AI Audio Generation.
// MIDI mode generations are MIDI generations. Project edits are AI MIDI edits.
func ResolveBilling(prompt, generationMode string, ctx ProjectContext) Classification {
	base := Classify(prompt, ctx)
	if base.Meter == MeterEdit {
		return base
	}
	if isAudioMode(generationMode) {
		return Classification{Meter: MeterSong, Operation: OpSongGeneration}
	}
	if generationMode == "midi" {
		return Classification{Meter: MeterMidi, Operation: OpMidiGeneration}
	}
	return base
}

type ProjectContext struct {
	TrackTypes []string `json:"trackTypes"`
}

type Classification struct {
	Meter     Meter         `json:"meter"`
	Operation OperationType `json:"operation"`
}

func Classify(prompt string, ctx ProjectContext) Classification {
	t := lower(prompt)
	types := make([]string, 0, len(ctx.TrackTypes))
	for _, raw := range ctx.TrackTypes {
		if raw != "" {
			types = append(types, lower(raw))
		}
	}
	empty := len(types) == 0

	if isExplicitNewSong(t) || empty {
		return Classification{Meter: MeterGeneration, Operation: OpSongGeneration}
	}

	if hasModifyLanguage(t) && hasAddPartLanguage(t) && (contains(t, " and ") || contains(t, ",")) {
		return Classification{Meter: MeterEdit, Operation: OpProjectEdit}
	}
	if hasRegexp(t, `\bregen(?:erate)?\b`) {
		return Classification{Meter: MeterEdit, Operation: OpProjectEdit}
	}
	if contains(t, "rewrite") && contains(t, "arrangement") {
		return Classification{Meter: MeterEdit, Operation: OpProjectEdit}
	}
	if hasRegexp(t, `\bremove\b`) {
		return Classification{Meter: MeterEdit, Operation: OpProjectEdit}
	}
	if hasRegexp(t, `\b(punchier|darker|brighter|softer)\b`) || contains(t, "more energy") || contains(t, "energetic") {
		return Classification{Meter: MeterEdit, Operation: OpProjectEdit}
	}
	if hasRegexp(t, `\bchange\b`) {
		return Classification{Meter: MeterEdit, Operation: OpProjectEdit}
	}
	if hasRegexp(t, `\b(create|generate|add)\b`) && contains(t, "pattern") && hasRegexp(t, `\b(for|in)\b`) && hasRegexp(t, `\b(chorus|verse|intro|bridge|outro|section)\b`) {
		return Classification{Meter: MeterGeneration, Operation: OpContentGeneration}
	}
	if hasRegexp(t, `\b(add|create|generate)\b`) {
		part := requestedPart(t)
		if part != "" {
			if !hasFamily(types, part) {
				return Classification{Meter: MeterGeneration, Operation: OpContentGeneration}
			}
			return Classification{Meter: MeterEdit, Operation: OpProjectEdit}
		}
	}
	return Classification{Meter: MeterEdit, Operation: OpProjectEdit}
}
