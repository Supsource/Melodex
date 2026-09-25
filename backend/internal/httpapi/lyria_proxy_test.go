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

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/authn"
	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/config"
	"github.com/Supsource/Melodex/backend/internal/lyria"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

func lyriaHandler(cfg config.Config) http.Handler {
	db := memory.New()
	usageSvc := usage.New(db)
	bill := billing.New(db, usageSvc, nil)
	return NewHandlerWithServices(cfg, stubVerifier{user: authn.User{ID: uuid.NewString()}}, stubPing{}, silentLog(), Services{
		Billing: bill,
		Usage:   usageSvc,
	})
}

func TestInstrumentGenerateUnauthorized(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{err: authn.ErrInvalidToken}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"x"}`))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestInstrumentGenerateUnavailableWithoutKey(t *testing.T) {
	cfg := testCfg()
	h := lyriaHandler(cfg)
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"isolated bass"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "sk-") || strings.Contains(rec.Body.String(), "openrouter.ai") {
		t.Fatalf("leaked provider detail: %s", rec.Body.String())
	}
}

func TestInstrumentGenerateOpenRouterAudio(t *testing.T) {
	const serverKey = "sk-openrouter-secret-never-return"
	audio := []byte("FAKEAUDIO")
	encoded := base64.StdEncoding.EncodeToString(audio)
	var gotAuth, gotPath, gotModel string
	var sawClientModel bool
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotPath = r.URL.Path
		raw, _ := io.ReadAll(r.Body)
		if strings.Contains(string(raw), "client-jwt") {
			t.Fatal("client jwt leaked upstream")
		}
		var body map[string]any
		if err := json.Unmarshal(raw, &body); err != nil {
			t.Fatalf("request json: %v", err)
		}
		gotModel, _ = body["model"].(string)
		if _, ok := body["audio"]; ok {
			t.Fatal("voice audio config is not part of the Lyria schema")
		}
		modalities, _ := body["modalities"].([]any)
		if len(modalities) != 2 || modalities[0] != "text" || modalities[1] != "audio" {
			t.Fatalf("modalities=%v", body["modalities"])
		}
		if _, ok := body["model"].(string); ok && strings.Contains(string(raw), "client-selected-model") {
			sawClientModel = true
		}
		if body["stream"] != true {
			t.Fatalf("stream=%v", body["stream"])
		}
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, `data: {"id":"gen_test","choices":[{"delta":{"audio":{"data":"`+encoded+`","transcript":"lyrics"}}}]}`+"\n\n")
		_, _ = io.WriteString(w, "data: [DONE]\n\n")
	}))
	t.Cleanup(upstream.Close)

	cfg := testCfg()
	cfg.OpenRouterAPIKey = serverKey
	cfg.OpenRouterBaseURL = upstream.URL
	cfg.OpenRouterLyriaModel = lyria.DefaultModel
	cfg.OpenRouterLyriaTimeout = 5 * time.Second
	h := lyriaHandler(cfg)
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"isolated electric bass","model":"client-selected-model"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if gotAuth != "Bearer "+serverKey {
		t.Fatalf("upstream auth=%q", gotAuth)
	}
	if gotPath != "/chat/completions" {
		t.Fatalf("path=%s", gotPath)
	}
	if gotModel != "google/lyria-3-pro-preview" {
		t.Fatalf("model=%q", gotModel)
	}
	if sawClientModel {
		t.Fatal("client model was forwarded")
	}
	bodyText := rec.Body.String()
	if strings.Contains(bodyText, serverKey) || strings.Contains(bodyText, "client-jwt") || strings.Contains(bodyText, "openrouter.ai") || strings.Contains(bodyText, "google/lyria") {
		t.Fatalf("provider detail leaked: %s", bodyText)
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	encodedBody, _ := body["audioBase64"].(string)
	decoded, err := base64.StdEncoding.DecodeString(encodedBody)
	if err != nil {
		t.Fatal(err)
	}
	if string(decoded) != string(audio) {
		t.Fatalf("audio=%q", decoded)
	}
	if body["mimeType"] != "audio/mpeg" {
		t.Fatalf("mime=%v", body["mimeType"])
	}
	if _, ok := body["model"]; ok {
		t.Fatalf("model leaked to client: %v", body["model"])
	}
	if _, ok := body["taskId"]; ok {
		t.Fatalf("provider id leaked to client: %v", body["taskId"])
	}
}

func TestInstrumentGenerateRejectsUpstreamError(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = io.WriteString(w, `{"error":{"message":"model rejected the request","type":"invalid_request_error","code":400}}`)
	}))
	t.Cleanup(upstream.Close)
	cfg := testCfg()
	cfg.OpenRouterAPIKey = "sk-openrouter-secret-never-return"
	cfg.OpenRouterBaseURL = upstream.URL
	cfg.OpenRouterLyriaModel = lyria.DefaultModel
	cfg.OpenRouterLyriaTimeout = 5 * time.Second
	h := lyriaHandler(cfg)
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"isolated bass"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "model rejected") || strings.Contains(rec.Body.String(), "sk-") {
		t.Fatalf("upstream detail leaked: %s", rec.Body.String())
	}
}

func TestInstrumentGenerateRetriesMissingAudio(t *testing.T) {
	audio := []byte("FAKEAUDIO")
	encoded := base64.StdEncoding.EncodeToString(audio)
	var hits int
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		w.Header().Set("Content-Type", "text/event-stream")
		if hits < 3 {
			_, _ = io.WriteString(w, "data: {\"choices\":[{\"delta\":{\"content\":\"\"}}]}\n\ndata: [DONE]\n")
			return
		}
		_, _ = io.WriteString(w, "data: {\"choices\":[{\"delta\":{\"audio\":{\"data\":\""+encoded+"\"}}}]}\n\ndata: [DONE]\n")
	}))
	t.Cleanup(upstream.Close)
	cfg := testCfg()
	cfg.OpenRouterAPIKey = "sk-openrouter-secret-never-return"
	cfg.OpenRouterBaseURL = upstream.URL
	cfg.OpenRouterLyriaModel = lyria.DefaultModel
	cfg.OpenRouterLyriaTimeout = 5 * time.Second
	h := lyriaHandler(cfg)
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"a sad beat","generationMode":"midi"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if hits != 3 {
		t.Fatalf("hits=%d", hits)
	}
}

func TestInstrumentGenerateMalformedStream(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, "data: not-json\n\n")
	}))
	t.Cleanup(upstream.Close)
	cfg := testCfg()
	cfg.OpenRouterAPIKey = "sk-openrouter-secret-never-return"
	cfg.OpenRouterBaseURL = upstream.URL
	cfg.OpenRouterLyriaModel = lyria.DefaultModel
	cfg.OpenRouterLyriaTimeout = 5 * time.Second
	h := lyriaHandler(cfg)
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"isolated bass"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestInstrumentGenerateAcceptsStemsMode(t *testing.T) {
	var hits int
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, "data: not-json\n\n")
	}))
	t.Cleanup(upstream.Close)
	cfg := testCfg()
	cfg.OpenRouterAPIKey = "sk-openrouter-secret-never-return"
	cfg.OpenRouterBaseURL = upstream.URL
	cfg.OpenRouterLyriaModel = lyria.DefaultModel
	cfg.OpenRouterLyriaTimeout = 5 * time.Second
	h := lyriaHandler(cfg)
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"a short song","generationMode":"stems"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code == http.StatusBadRequest {
		t.Fatalf("stems mode rejected: %s", rec.Body.String())
	}
	if hits != 1 {
		t.Fatalf("hits=%d", hits)
	}
}

func TestInstrumentGenerateRejectsUnknownMode(t *testing.T) {
	cfg := testCfg()
	cfg.OpenRouterAPIKey = "sk-openrouter-secret-never-return"
	h := lyriaHandler(cfg)
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"a short song","generationMode":"karaoke"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestInstrumentGenerateConfig(t *testing.T) {
	cfg := config.Config{}
	if cfg.OpenRouterAPIKey != "" {
		t.Fatal("expected empty key")
	}
}
