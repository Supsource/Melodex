package usage_test

import (
	"testing"

	"github.com/Supsource/Melodex/backend/internal/usage"
)

func TestClassifyGoldens(t *testing.T) {
	cases := []struct {
		name       string
		prompt     string
		trackTypes []string
		meter      usage.Meter
		op         usage.OperationType
	}{
		{"empty create lofi", "Create a chill lo-fi beat at 85 BPM", nil, usage.MeterGeneration, usage.OpSongGeneration},
		{"empty cinematic", "Generate a cinematic track", nil, usage.MeterGeneration, usage.OpSongGeneration},
		{"add missing bass", "Add a bassline", []string{"drums", "piano"}, usage.MeterGeneration, usage.OpContentGeneration},
		{"add missing drums", "Add a missing drum pattern", []string{"piano", "bass"}, usage.MeterGeneration, usage.OpContentGeneration},
		{"change bass", "Change the bassline", []string{"bass"}, usage.MeterEdit, usage.OpProjectEdit},
		{"chorus punchier", "Make the chorus punchier", []string{"drums", "bass", "piano", "lead"}, usage.MeterEdit, usage.OpProjectEdit},
		{"rewrite arrangement", "Rewrite the arrangement", []string{"drums", "bass", "piano"}, usage.MeterEdit, usage.OpProjectEdit},
		{"new drum pattern for chorus", "Create a new drum pattern for the chorus", []string{"drums"}, usage.MeterGeneration, usage.OpContentGeneration},
		{"compound modify and add", "Make the chorus more energetic, add strings and change the bassline", []string{"drums", "bass", "piano"}, usage.MeterEdit, usage.OpProjectEdit},
		{"regenerate melody", "Regenerate the melody", []string{"lead"}, usage.MeterEdit, usage.OpProjectEdit},
		{"new song on existing", "Generate a completely new song", []string{"drums", "bass", "piano"}, usage.MeterGeneration, usage.OpSongGeneration},
		{"new melody missing", "Generate a new melody", []string{"piano"}, usage.MeterGeneration, usage.OpContentGeneration},
		{"bass darker", "Make the bass darker", []string{"bass"}, usage.MeterEdit, usage.OpProjectEdit},
		{"remove drums intro", "Remove the drums from the intro", []string{"drums"}, usage.MeterEdit, usage.OpProjectEdit},
		{"change piano chords", "Change the piano chords", []string{"drums", "bass", "piano"}, usage.MeterEdit, usage.OpProjectEdit},
		{"energy on verse", "Add more energy to the second verse", []string{"drums", "bass", "piano"}, usage.MeterEdit, usage.OpProjectEdit},
		{"regenerate bass", "Regenerate the bass", []string{"bass"}, usage.MeterEdit, usage.OpProjectEdit},
		{"generate bass that exists", "Generate a bassline", []string{"drums", "bass", "piano"}, usage.MeterEdit, usage.OpProjectEdit},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := usage.Classify(tc.prompt, usage.ProjectContext{TrackTypes: tc.trackTypes})
			if got.Meter != tc.meter || got.Operation != tc.op {
				t.Fatalf("got %+v want %s %s", got, tc.meter, tc.op)
			}
		})
	}
	if len(cases) != 18 {
		t.Fatalf("want 18 goldens, got %d", len(cases))
	}
}
