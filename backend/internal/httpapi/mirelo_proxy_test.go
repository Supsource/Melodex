package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Supsource/Melodex/backend/internal/authn"
	"github.com/Supsource/Melodex/backend/internal/mirelo"
)

func TestInstrumentTranscribeUnauthorized(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{err: authn.ErrInvalidToken}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/transcribe", strings.NewReader(`{"audioBase64":"QQ=="}`))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestInstrumentTranscribeUnavailableWithoutKey(t *testing.T) {
	cfg := testCfg()
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/transcribe", strings.NewReader(`{"audioBase64":"QQ=="}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "sk-") {
		t.Fatalf("leaked secret: %s", rec.Body.String())
	}
}

func TestInstrumentTranscribeDurationCapDoesNotCallUpstream(t *testing.T) {
	called := false
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		http.NotFound(w, r)
	}))
	t.Cleanup(upstream.Close)

	cfg := testCfg()
	cfg.MireloAPIKey = "sk-mirelo-secret-never-return"
	cfg.MireloBaseURL = upstream.URL
	cfg.MireloMaxTranscriptionSeconds = 1
	cfg.MireloPollTimeout = 2 * time.Second
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())

	wav := mustSilenceWAV(1500)
	body, _ := json.Marshal(map[string]any{
		"audioBase64":    base64.StdEncoding.EncodeToString(wav),
		"mimeType":       "audio/wav",
		"durationMs":     1500,
		"instrumentHint": "electric_bass",
	})
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/transcribe", strings.NewReader(string(body)))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if called {
		t.Fatal("upstream called for over-cap audio")
	}
	var parsed map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
		t.Fatal(err)
	}
	if parsed["midiFailed"] != true || parsed["skipReason"] != mirelo.SkipCap {
		t.Fatalf("body=%s", rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "sk-mirelo") || strings.Contains(rec.Body.String(), "job_url") || strings.Contains(rec.Body.String(), "credits") {
		t.Fatalf("vendor leak: %s", rec.Body.String())
	}
}

func TestInstrumentTranscribePreflightThenJobNoVendorLeak(t *testing.T) {
	const serverKey = "sk-mirelo-secret-never-return"
	var gotAuth string
	var sawPreflight, sawJobs bool
	polls := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/upload" {
			gotAuth = r.Header.Get("Authorization")
		}
		switch {
		case r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/v2/audio-to-midi/v1.0/preflight"):
			sawPreflight = true
			if strings.Contains(r.URL.RawQuery, "duration_ms=") == false {
				t.Fatal("preflight missing duration_ms")
			}
			ready := "ready"
			_ = json.NewEncoder(w).Encode(map[string]any{
				"credits": 3, "billing_mode": "metered", "credits_required": 3,
				"credits_available": 10, "credit_shortfall": 0, "recovery_action": nil,
				"recovery_url": nil, "provisioning_state": ready, "provisioning_deadline": nil,
				"estimated_ms": 800,
			})
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/v2/assets"):
			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"asset_id":   "11111111-1111-1111-1111-111111111111",
				"upload_url": "http://" + r.Host + "/upload",
			})
		case r.URL.Path == "/upload":
			w.WriteHeader(http.StatusOK)
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/v2/audio-to-midi/v1.0/jobs"):
			sawJobs = true
			raw, _ := io.ReadAll(r.Body)
			if strings.Contains(string(raw), "client-jwt") {
				t.Fatal("client jwt leaked to mirelo")
			}
			w.WriteHeader(http.StatusAccepted)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"job_id":                  "22222222-2222-2222-2222-222222222222",
				"job_url":                 "/v2/audio-to-midi/v1.0/jobs/22222222-2222-2222-2222-222222222222",
				"estimated_ms":            800,
				"estimated_completion_at": "2024-01-15T10:30:01.000Z",
			})
		case strings.Contains(r.URL.Path, "/v2/audio-to-midi/v1.0/jobs/"):
			polls++
			_ = json.NewEncoder(w).Encode(map[string]any{
				"job_id":       "22222222-2222-2222-2222-222222222222",
				"status":       "succeeded",
				"created_at":   "2024-01-15T10:30:00.000Z",
				"completed_at": "2024-01-15T10:30:01.000Z",
				"request":      map[string]any{},
				"result": map[string]any{
					"midi_url":         "https://cdn.mirelo.ai/secret.mid",
					"notes":            []map[string]any{{"pitch": 40, "start": 0, "end": 0.4, "instrument": "electric_bass", "velocity": 80}},
					"duration_seconds": 0.25,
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

	cfg := testCfg()
	cfg.MireloAPIKey = serverKey
	cfg.MireloBaseURL = upstream.URL
	cfg.MireloMaxTranscriptionSeconds = 60
	cfg.MireloPollTimeout = 5 * time.Second
	cfg.MireloPollInterval = time.Second
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	wav := mustSilenceWAV(250)
	payload, _ := json.Marshal(map[string]any{
		"audioBase64":    base64.StdEncoding.EncodeToString(wav),
		"mimeType":       "audio/wav",
		"durationMs":     250,
		"instrumentHint": "electric_bass",
		"bpm":            95,
	})
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/transcribe", strings.NewReader(string(payload)))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if gotAuth != "Bearer "+serverKey {
		t.Fatalf("upstream auth=%q", gotAuth)
	}
	if !sawPreflight || !sawJobs {
		t.Fatalf("preflight=%v jobs=%v", sawPreflight, sawJobs)
	}
	if strings.Contains(rec.Body.String(), serverKey) || strings.Contains(rec.Body.String(), "client-jwt") {
		t.Fatalf("secret leaked: %s", rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "midi_url") || strings.Contains(rec.Body.String(), "cdn.mirelo") || strings.Contains(rec.Body.String(), "credit") {
		t.Fatalf("vendor leak: %s", rec.Body.String())
	}
	var parsed instrumentTranscribeResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
		t.Fatal(err)
	}
	if parsed.MIDIFailed || len(parsed.Notes) != 1 || parsed.Notes[0].Pitch != 40 {
		t.Fatalf("parsed=%+v", parsed)
	}
}

func mustSilenceWAV(durationMS int) []byte {
	// 8 kHz mono 16-bit PCM
	n := 8000 * 2 * durationMS / 1000
	pcm := make([]byte, n)
	buf := make([]byte, 44+len(pcm))
	copy(buf[0:4], "RIFF")
	putU32 := func(off int, v uint32) {
		buf[off] = byte(v)
		buf[off+1] = byte(v >> 8)
		buf[off+2] = byte(v >> 16)
		buf[off+3] = byte(v >> 24)
	}
	putU16 := func(off int, v uint16) {
		buf[off] = byte(v)
		buf[off+1] = byte(v >> 8)
	}
	putU32(4, uint32(36+len(pcm)))
	copy(buf[8:12], "WAVE")
	copy(buf[12:16], "fmt ")
	putU32(16, 16)
	putU16(20, 1)
	putU16(22, 1)
	putU32(24, 8000)
	putU32(28, 16000)
	putU16(32, 2)
	putU16(34, 16)
	copy(buf[36:40], "data")
	putU32(40, uint32(len(pcm)))
	copy(buf[44:], pcm)
	return buf
}
