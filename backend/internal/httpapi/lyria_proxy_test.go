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
	"github.com/Supsource/Melodex/backend/internal/config"
)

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
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"isolated bass"}`))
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

func TestInstrumentGenerateSubmitPollDownload(t *testing.T) {
	const serverKey = "sk-picsart-secret-never-return"
	audio := []byte("FAKEAUDIO")
	var gotAuth, gotSubmitPath string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/cdn/result.mp3" {
			gotAuth = r.Header.Get("Authorization")
		}
		if r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/workflows/v1/models/submit") {
			gotSubmitPath = r.URL.Path
			raw, _ := io.ReadAll(r.Body)
			if strings.Contains(string(raw), "client-jwt") {
				t.Fatal("client jwt leaked to picsart")
			}
			var body map[string]any
			if err := json.Unmarshal(raw, &body); err != nil {
				t.Fatalf("submit json: %v", err)
			}
			params, _ := body["params"].(map[string]any)
			if params["model"] != "lyria-3.5" {
				t.Fatalf("model=%v", params["model"])
			}
			inner, _ := params["params"].(map[string]any)
			if inner["prompt"] != "isolated electric bass" {
				t.Fatalf("prompt=%v", inner["prompt"])
			}
			if _, ok := inner["duration"]; ok {
				t.Fatal("duration is not a documented Lyria 3.5 parameter")
			}
			if _, ok := inner["bpm"]; ok {
				t.Fatal("bpm is not a documented Lyria 3.5 parameter")
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"status":"success","response":{"id":"task_abc123"}}`))
			return
		}
		if r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/workflows/v1/models/task_abc123/result") {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{
			  "status":"success",
			  "response":{
			    "id":"task_abc123",
			    "status":"COMPLETED",
			    "result":{
			      "url":"` + "http://" + r.Host + `/cdn/result.mp3",
			      "items":[{"url":"http://` + r.Host + `/cdn/ignored.mp3"}],
			      "model":"lyria-3.5"
			    },
			    "usage":{"credits":3}
			  }
			}`))
			return
		}
		if r.URL.Path == "/cdn/result.mp3" {
			w.Header().Set("Content-Type", "audio/mpeg")
			_, _ = w.Write(audio)
			return
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(upstream.Close)

	cfg := testCfg()
	cfg.PicsartAPIKey = serverKey
	cfg.PicsartBaseURL = upstream.URL
	cfg.PicsartLyriaModel = "lyria-3.5"
	cfg.PicsartLyriaTimeout = 5 * time.Second
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/instruments/generate", strings.NewReader(`{"prompt":"isolated electric bass"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if gotAuth != "Bearer "+serverKey {
		t.Fatalf("upstream auth=%q", gotAuth)
	}
	if gotSubmitPath == "" {
		t.Fatal("submit not called")
	}
	if strings.Contains(rec.Body.String(), serverKey) || strings.Contains(rec.Body.String(), "client-jwt") {
		t.Fatalf("secret leaked: %s", rec.Body.String())
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	encoded, _ := body["audioBase64"].(string)
	decoded, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		t.Fatal(err)
	}
	if string(decoded) != string(audio) {
		t.Fatalf("audio=%q", decoded)
	}
	if body["model"] != "lyria-3.5" {
		t.Fatalf("model=%v", body["model"])
	}
}

func TestInstrumentGenerateConfig(t *testing.T) {
	cfg := config.Config{}
	if cfg.PicsartAPIKey != "" {
		t.Fatal("expected empty key")
	}
}
