package httpapi

import (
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

func TestAIChatCompletionsUnauthorized(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{err: authn.ErrInvalidToken}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/chat/completions", strings.NewReader(`{"model":"x"}`))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "sk-") {
		t.Fatalf("response leaked a key-like secret: %s", rec.Body.String())
	}
}

func TestAIChatCompletionsUnavailableWithoutKey(t *testing.T) {
	cfg := testCfg()
	cfg.AIRouterURL = config.DefaultAIRouterURL
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/chat/completions", strings.NewReader(`{"model":"x"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	var body map[string]string
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	if body["error"] != "AI unavailable" {
		t.Fatalf("body=%v", body)
	}
}

func TestAIChatCompletionsRejectsClientControlledUpstream(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("upstream must not be called for oversized/invalid config tests")
	}))
	t.Cleanup(upstream.Close)

	cfg := testCfg()
	cfg.AIRouterURL = "file:///etc/passwd"
	cfg.AIRouterAPIKey = "sk-server-secret"
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/chat/completions", strings.NewReader(`{"url":"`+upstream.URL+`"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestAIChatCompletionsForwardsServerKeyNotClientJWT(t *testing.T) {
	const serverKey = "sk-server-secret-never-return"
	const clientJWT = "client-jwt-must-not-upstream"
	var gotAuth, gotPath, gotQuery, gotCookie, gotUA, gotBody string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotPath = r.URL.Path
		gotQuery = r.URL.RawQuery
		gotCookie = r.Header.Get("Cookie")
		gotUA = r.Header.Get("User-Agent")
		raw, _ := io.ReadAll(r.Body)
		gotBody = string(raw)
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Set-Cookie", "secret=1")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-1","choices":[{"message":{"role":"assistant","content":"ok"}}]}`))
	}))
	t.Cleanup(upstream.Close)

	cfg := testCfg()
	cfg.AIRouterURL = upstream.URL + "/v1"
	cfg.AIRouterAPIKey = serverKey
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(
		http.MethodPost,
		"/v1/ai/chat/completions?host=evil.example",
		strings.NewReader(`{"model":"anthropic/claude-sonnet-4","stream":false}`),
	)
	req.Header.Set("Authorization", "Bearer "+clientJWT)
	req.Header.Set("Cookie", "melodex=client-session")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "Go-http-client/1.1")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if gotAuth != "Bearer "+serverKey {
		t.Fatalf("upstream Authorization=%q", gotAuth)
	}
	if strings.Contains(gotAuth, clientJWT) {
		t.Fatal("client JWT forwarded to AIRouter")
	}
	if gotCookie != "" {
		t.Fatalf("client cookie forwarded: %q", gotCookie)
	}
	if gotUA != aiRouterUserAgent {
		t.Fatalf("upstream User-Agent=%q", gotUA)
	}
	if gotPath != "/v1/chat/completions" {
		t.Fatalf("upstream path=%q", gotPath)
	}
	if gotQuery != "" {
		t.Fatalf("client query forwarded: %q", gotQuery)
	}
	if !strings.Contains(gotBody, "claude-sonnet-4") {
		t.Fatalf("body not forwarded: %q", gotBody)
	}
	if rec.Header().Get("Set-Cookie") != "" {
		t.Fatalf("Set-Cookie leaked: %q", rec.Header().Get("Set-Cookie"))
	}
	if strings.Contains(rec.Body.String(), serverKey) {
		t.Fatal("server key appeared in response body")
	}
}

func TestAIChatCompletionsRejectsOversizedBody(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		t.Fatal("upstream must not receive oversized bodies")
	}))
	t.Cleanup(upstream.Close)

	cfg := testCfg()
	cfg.AIRouterURL = upstream.URL + "/v1"
	cfg.AIRouterAPIKey = "sk-server"
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/chat/completions", strings.NewReader(strings.Repeat("a", aiChatBodyLimit+1)))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestAIChatCompletionsStreamsSSE(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			t.Fatal("missing flusher")
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"content\":\"hel\"}}]}\n\n"))
		flusher.Flush()
		time.Sleep(20 * time.Millisecond)
		_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"content\":\"lo\"}}]}\n\n"))
		flusher.Flush()
		_, _ = w.Write([]byte("data: [DONE]\n\n"))
		flusher.Flush()
	}))
	t.Cleanup(upstream.Close)

	cfg := testCfg()
	cfg.AIRouterURL = upstream.URL + "/v1"
	cfg.AIRouterAPIKey = "sk-server"
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/chat/completions", strings.NewReader(`{"stream":true}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	if !strings.Contains(body, "hel") || !strings.Contains(body, "lo") || !strings.Contains(body, "[DONE]") {
		t.Fatalf("sse body=%q", body)
	}
}

func TestAIChatCompletionsUpstreamDown(t *testing.T) {
	cfg := testCfg()
	cfg.AIRouterURL = "http://127.0.0.1:1/v1"
	cfg.AIRouterAPIKey = "sk-server"
	h := NewHandler(cfg, stubVerifier{user: authn.User{ID: "user-1"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodPost, "/v1/ai/chat/completions", strings.NewReader(`{"model":"x"}`))
	req.Header.Set("Authorization", "Bearer client-jwt")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if strings.Contains(strings.ToLower(rec.Body.String()), "sk-server") {
		t.Fatal("server key leaked in upstream error")
	}
}

func TestJoinURLPath(t *testing.T) {
	if got := joinURLPath("/v1", "/chat/completions"); got != "/v1/chat/completions" {
		t.Fatalf("got %q", got)
	}
	if got := joinURLPath("", "/chat/completions"); got != "/chat/completions" {
		t.Fatalf("got %q", got)
	}
}
