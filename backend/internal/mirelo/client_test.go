package mirelo

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestDocumentedInstrumentEnum(t *testing.T) {
	if !IsDocumentedInstrument("electric_bass") || !IsDocumentedInstrument("drums") {
		t.Fatal("expected documented instruments")
	}
	if IsDocumentedInstrument("pluck") || IsDocumentedInstrument("bass") {
		t.Fatal("undocumented names must not be treated as request enum values")
	}
}

func TestSelectPartPrefersHintAndExcludesDrumsVocals(t *testing.T) {
	notes := []rawNote{
		{Pitch: 36, Start: 0, End: 0.2, Instrument: "drums", Velocity: 90},
		{Pitch: 40, Start: 0, End: 0.4, Instrument: "electric_bass", Velocity: 80},
		{Pitch: 42, Start: 0.4, End: 0.8, Instrument: "electric_bass", Velocity: 70},
		{Pitch: 60, Start: 0, End: 0.3, Instrument: "voice", Velocity: 60},
		{Pitch: 64, Start: 0, End: 0.5, Instrument: "synth_lead", Velocity: 100},
	}
	selected, part, ok := SelectPart(notes, "electric_bass")
	if !ok || part != "electric_bass" {
		t.Fatalf("part=%q ok=%v", part, ok)
	}
	if len(selected) != 2 {
		t.Fatalf("len=%d", len(selected))
	}
	for _, n := range selected {
		if isDrumOrVocal(n.Instrument) {
			t.Fatalf("imported excluded instrument %q", n.Instrument)
		}
	}
}

func TestSelectPartSingleNonDrumThenDensest(t *testing.T) {
	single := []rawNote{
		{Pitch: 36, Start: 0, End: 0.2, Instrument: "drums", Velocity: 90},
		{Pitch: 72, Start: 0, End: 0.5, Instrument: "synth_lead", Velocity: 80},
	}
	selected, part, ok := SelectPart(single, "piano")
	if !ok || part != "synth_lead" || len(selected) != 1 {
		t.Fatalf("single part=%q ok=%v n=%d", part, ok, len(selected))
	}

	multi := []rawNote{
		{Pitch: 40, Start: 0, End: 0.2, Instrument: "electric_bass", Velocity: 80},
		{Pitch: 64, Start: 0, End: 0.5, Instrument: "synth_lead", Velocity: 80},
		{Pitch: 67, Start: 0.5, End: 1.0, Instrument: "synth_lead", Velocity: 80},
		{Pitch: 60, Start: 0, End: 0.4, Instrument: "voice", Velocity: 80},
	}
	selected, part, ok = SelectPart(multi, "")
	if !ok || part != "synth_lead" || len(selected) != 2 {
		t.Fatalf("densest part=%q ok=%v n=%d", part, ok, len(selected))
	}
}

func TestSelectPartEmptyWhenOnlyDrums(t *testing.T) {
	_, _, ok := SelectPart([]rawNote{
		{Pitch: 36, Start: 0, End: 0.2, Instrument: "drums", Velocity: 90},
	}, "electric_bass")
	if ok {
		t.Fatal("expected no selectable part")
	}
}

func TestWavDurationMS(t *testing.T) {
	wav := silenceWAV(1500, 44100, 2)
	ms, ok := wavDurationMS(wav)
	if !ok {
		t.Fatal("expected wav duration")
	}
	if ms < 1400 || ms > 1600 {
		t.Fatalf("duration ms=%d", ms)
	}
}

func TestTranscribeSkipsOverCapWithoutHTTP(t *testing.T) {
	client := New("http://127.0.0.1:1", "sk-test", time.Second, 1, time.Second)
	wav := silenceWAV(1500, 8000, 1)
	result, err := client.Transcribe(t.Context(), TranscribeInput{Audio: wav, ContentType: "audio/wav", DurationMS: 1500})
	if err != nil {
		t.Fatal(err)
	}
	if !result.MIDIFailed || result.SkipReason != SkipCap {
		t.Fatalf("result=%+v", result)
	}
}

func TestTranscribeHappyPathAndIgnoresProcessingNotes(t *testing.T) {
	const key = "sk-mirelo-secret"
	var putAuth string
	var gotJobBody string
	var preflightDuration string
	polls := 0
	var sawJobs bool
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/upload" {
			putAuth = r.Header.Get("Authorization")
			w.WriteHeader(http.StatusOK)
			return
		}
		if r.Header.Get("Authorization") != "Bearer "+key {
			http.Error(w, "nope", http.StatusUnauthorized)
			return
		}
		switch {
		case r.Method == http.MethodGet && r.URL.Path == PathPreflight:
			preflightDuration = r.URL.Query().Get("duration_ms")
			ready := "ready"
			_ = json.NewEncoder(w).Encode(preflightResponse{
				BillingMode:       "metered",
				CreditShortfall:   0,
				ProvisioningState: &ready,
				Credits:           3,
				CreditsRequired:   3,
				EstimatedMS:       1000,
			})
		case r.Method == http.MethodPost && r.URL.Path == PathAssets:
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(assetCreateResponse{
				AssetID:   "11111111-1111-1111-1111-111111111111",
				UploadURL: "http://" + r.Host + "/upload",
			})
		case r.Method == http.MethodPost && r.URL.Path == PathJobs:
			sawJobs = true
			raw, _ := io.ReadAll(r.Body)
			gotJobBody = string(raw)
			w.WriteHeader(http.StatusAccepted)
			_ = json.NewEncoder(w).Encode(jobCreateResponse{
				JobID:  "22222222-2222-2222-2222-222222222222",
				JobURL: PathJobs + "/22222222-2222-2222-2222-222222222222",
			})
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, PathJobs+"/"):
			polls++
			if polls == 1 {
				_ = json.NewEncoder(w).Encode(map[string]any{
					"job_id":                  "22222222-2222-2222-2222-222222222222",
					"status":                  "processing",
					"created_at":              "2024-01-15T10:30:00.000Z",
					"estimated_completion_at": "2024-01-15T10:30:45.000Z",
					"estimated_ms":            1000,
					"progress_percent":        10,
					"note_count":              1,
					"request":                 map[string]any{},
					"notes": []rawNote{{
						Pitch: 1, Start: 0, End: 1, Instrument: "electric_bass", Velocity: 1,
					}},
				})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"job_id":       "22222222-2222-2222-2222-222222222222",
				"status":       "succeeded",
				"created_at":   "2024-01-15T10:30:00.000Z",
				"completed_at": "2024-01-15T10:30:02.000Z",
				"request":      map[string]any{},
				"result": map[string]any{
					"midi_url":         "https://cdn.mirelo.ai/x.mid",
					"notes":            []rawNote{{Pitch: 40, Start: 0, End: 0.5, Instrument: "electric_bass", Velocity: 80}},
					"duration_seconds": 1.5,
					"note_count":       1,
					"timing":           map[string]any{"requested": "quantized", "applied": "quantized"},
					"tempo_bpm":        95,
				},
			})
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(upstream.Close)

	client := New(upstream.URL, key, 5*time.Second, 60, time.Second)
	client.Sleep = func(context.Context, time.Duration) error { return nil }
	wav := silenceWAV(250, 8000, 1)
	result, err := client.Transcribe(t.Context(), TranscribeInput{
		Audio:          wav,
		ContentType:    "audio/wav",
		DurationMS:     250,
		BPM:            95,
		InstrumentHint: "electric_bass",
	})
	if err != nil {
		t.Fatal(err)
	}
	if result.MIDIFailed || len(result.Notes) != 1 || result.Notes[0].Pitch != 40 {
		t.Fatalf("result=%+v", result)
	}
	if result.Notes[0].Start != 0 || result.TranscriptionJobID == "" {
		t.Fatalf("result=%+v", result)
	}
	if putAuth != "" {
		t.Fatalf("upload sent authorization %q", putAuth)
	}
	if preflightDuration == "" {
		t.Fatal("preflight not called")
	}
	if !sawJobs {
		t.Fatal("jobs not created")
	}
	if !strings.Contains(gotJobBody, `"type":"asset"`) {
		t.Fatalf("job body=%s", gotJobBody)
	}
	if strings.Contains(gotJobBody, "midi_url") {
		t.Fatal("request must not invent output fields")
	}
	if !strings.Contains(gotJobBody, `"timing":"quantized"`) || !strings.Contains(gotJobBody, `"mode":"fixed"`) {
		t.Fatalf("single-instrument job body=%s", gotJobBody)
	}
}

func TestTranscribePreflightShortfallDoesNotCreateJob(t *testing.T) {
	createdJob := false
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == PathPreflight {
			ready := "ready"
			_ = json.NewEncoder(w).Encode(preflightResponse{
				BillingMode:       "metered",
				CreditShortfall:   12,
				ProvisioningState: &ready,
			})
			return
		}
		if r.URL.Path == PathJobs {
			createdJob = true
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(upstream.Close)
	client := New(upstream.URL, "sk-test", time.Second, 60, time.Second)
	wav := silenceWAV(250, 8000, 1)
	result, err := client.Transcribe(t.Context(), TranscribeInput{Audio: wav, ContentType: "audio/wav", DurationMS: 250})
	if err != nil {
		t.Fatal(err)
	}
	if !result.MIDIFailed || result.SkipReason != SkipPreflight {
		t.Fatalf("result=%+v", result)
	}
	if createdJob {
		t.Fatal("job created after preflight shortfall")
	}
}

func TestTranscribeTimeoutAndErroredAndInvalid(t *testing.T) {
	t.Run("timeout", func(t *testing.T) {
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ready := "ready"
			switch {
			case r.URL.Path == PathPreflight:
				_ = json.NewEncoder(w).Encode(preflightResponse{BillingMode: "unmetered", ProvisioningState: &ready})
			case r.URL.Path == PathAssets:
				w.WriteHeader(http.StatusCreated)
				_ = json.NewEncoder(w).Encode(assetCreateResponse{AssetID: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", UploadURL: "http://" + r.Host + "/upload"})
			case r.URL.Path == "/upload":
				w.WriteHeader(http.StatusOK)
			case r.URL.Path == PathJobs:
				w.WriteHeader(http.StatusAccepted)
				_ = json.NewEncoder(w).Encode(jobCreateResponse{JobID: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", JobURL: PathJobs + "/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"})
			default:
				_ = json.NewEncoder(w).Encode(map[string]any{
					"job_id":                  "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
					"status":                  "processing",
					"notes":                   []any{},
					"note_count":              0,
					"progress_percent":        1,
					"created_at":              "2024-01-15T10:30:00.000Z",
					"estimated_completion_at": "2024-01-15T10:30:45.000Z",
					"estimated_ms":            1000,
					"request":                 map[string]any{},
				})
			}
		}))
		t.Cleanup(upstream.Close)
		client := New(upstream.URL, "sk-test", 20*time.Millisecond, 60, time.Second)
		client.Sleep = func(ctx context.Context, _ time.Duration) error { return ctx.Err() }
		wav := silenceWAV(250, 8000, 1)
		result, err := client.Transcribe(t.Context(), TranscribeInput{Audio: wav, ContentType: "audio/wav", DurationMS: 250})
		if err != nil {
			t.Fatal(err)
		}
		if !result.MIDIFailed || result.SkipReason != SkipTimeout {
			t.Fatalf("result=%+v", result)
		}
	})

	t.Run("errored", func(t *testing.T) {
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ready := "ready"
			switch {
			case r.URL.Path == PathPreflight:
				_ = json.NewEncoder(w).Encode(preflightResponse{BillingMode: "unmetered", ProvisioningState: &ready})
			case r.URL.Path == PathAssets:
				w.WriteHeader(http.StatusCreated)
				_ = json.NewEncoder(w).Encode(assetCreateResponse{AssetID: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", UploadURL: "http://" + r.Host + "/upload"})
			case r.URL.Path == "/upload":
				w.WriteHeader(http.StatusOK)
			case r.URL.Path == PathJobs:
				w.WriteHeader(http.StatusAccepted)
				_ = json.NewEncoder(w).Encode(jobCreateResponse{JobID: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", JobURL: PathJobs + "/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"})
			default:
				_ = json.NewEncoder(w).Encode(map[string]any{
					"job_id":     "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
					"status":     "errored",
					"created_at": "2024-01-15T10:30:00.000Z",
					"request":    map[string]any{},
					"error":      map[string]any{"code": "failed", "message": "nope", "http_status": 500},
				})
			}
		}))
		t.Cleanup(upstream.Close)
		client := New(upstream.URL, "sk-test", time.Second, 60, time.Second)
		wav := silenceWAV(250, 8000, 1)
		result, err := client.Transcribe(t.Context(), TranscribeInput{Audio: wav, ContentType: "audio/wav", DurationMS: 250})
		if err != nil {
			t.Fatal(err)
		}
		if !result.MIDIFailed || result.SkipReason != SkipUpstream {
			t.Fatalf("result=%+v", result)
		}
	})
}

func TestArrangementJobRequestsPerformanceTiming(t *testing.T) {
	var got string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		got = string(raw)
		w.WriteHeader(http.StatusAccepted)
		_ = json.NewEncoder(w).Encode(jobCreateResponse{
			JobID:  "22222222-2222-2222-2222-222222222222",
			JobURL: PathJobs + "/22222222-2222-2222-2222-222222222222",
		})
	}))
	t.Cleanup(upstream.Close)
	client := New(upstream.URL, "sk-test", time.Second, 60, time.Second)
	if _, _, err := client.createJob(t.Context(), "11111111-1111-1111-1111-111111111111", TranscribeInput{
		BPM:               85,
		AllParts:          true,
		PerformanceTiming: true,
	}); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(got, `"timing":"performance"`) || strings.Contains(got, "quantized") || strings.Contains(got, "tempo") {
		t.Fatalf("job body=%s", got)
	}
}

func TestArrangementPartsKeepsLabelsAndDropsVocals(t *testing.T) {
	parts := ArrangementParts([]rawNote{
		{Pitch: 40, Start: 0, End: 0.4, Instrument: "electric_bass", Velocity: 80},
		{Pitch: 60, Start: 0, End: 0.5, Instrument: "acoustic_piano", Velocity: 70},
		{Pitch: 36, Start: 0, End: 0.2, Instrument: "drums", Velocity: 90},
		{Pitch: 64, Start: 0, End: 0.3, Instrument: "voice", Velocity: 80},
		{Pitch: 67, Start: 0, End: 0.3, Instrument: "unknown", Velocity: 80},
	})
	if len(parts) != 4 {
		t.Fatalf("parts=%d", len(parts))
	}
	got := map[string]int{}
	for _, part := range parts {
		got[part.Instrument] = len(part.Notes)
	}
	for _, key := range []string{"acoustic_piano", "drums", "electric_bass", "unknown"} {
		if got[key] != 1 {
			t.Fatalf("missing %s in %+v", key, got)
		}
	}
	if _, vocal := got["voice"]; vocal {
		t.Fatal("vocals must not be returned")
	}
}
