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

type Classification struct {
	Meter     Meter         `json:"meter"`
	Operation OperationType `json:"operation"`
}

// FromOperation maps an operation that actually ran (reported by the tool executor) to its
// billing class. Billing never inspects a user's prompt. It returns false for unknown values.
func FromOperation(op string) (Classification, bool) {
	switch OperationType(op) {
	case OpSongGeneration, OpMidiGeneration, OpContentGeneration, OpProjectEdit:
		o := OperationType(op)
		return Classification{Meter: MeterFor(o), Operation: o}, true
	default:
		return Classification{}, false
	}
}

// FromMode maps an explicit generation mode chosen in the UI (a control, not free text) to its
// billing class: audio modes, including stems, are one AI Audio Generation; "midi" is one MIDI
// generation. It returns false for anything else.
func FromMode(mode string) (Classification, bool) {
	switch mode {
	case "wav", "instrument_only", "instrument_vocals", "stems":
		return Classification{Meter: MeterSong, Operation: OpSongGeneration}, true
	case "midi":
		return Classification{Meter: MeterMidi, Operation: OpMidiGeneration}, true
	default:
		return Classification{}, false
	}
}
