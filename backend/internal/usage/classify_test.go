package usage_test

import (
	"testing"

	"github.com/Supsource/Melodex/backend/internal/usage"
)

func TestFromOperationMapsMeters(t *testing.T) {
	if _, ok := usage.FromOperation(""); ok {
		t.Fatal("empty operation is not billable")
	}
	if _, ok := usage.FromOperation("bogus"); ok {
		t.Fatal("unknown operation is not billable")
	}
	got, ok := usage.FromOperation("midi_generation")
	if !ok || got.Meter != usage.MeterMidi {
		t.Fatalf("midi_generation => %+v ok=%v", got, ok)
	}
	got, _ = usage.FromOperation("project_edit")
	if got.Meter != usage.MeterEdit {
		t.Fatalf("project_edit => %+v", got)
	}
}

func TestFromModeMapsControlsNotText(t *testing.T) {
	for _, m := range []string{"wav", "stems", "instrument_only", "instrument_vocals"} {
		got, ok := usage.FromMode(m)
		if !ok || got.Meter != usage.MeterSong {
			t.Fatalf("%s => %+v ok=%v", m, got, ok)
		}
	}
	if got, ok := usage.FromMode("midi"); !ok || got.Meter != usage.MeterMidi {
		t.Fatalf("midi => %+v", got)
	}
	if _, ok := usage.FromMode(""); ok {
		t.Fatal("empty mode must not be billable")
	}
}
