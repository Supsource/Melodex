package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Supsource/Melodex/backend/internal/authn"
	"github.com/Supsource/Melodex/backend/internal/config"
)

type stubPing struct {
	err error
}

func (s stubPing) Ping(context.Context) error { return s.err }

type stubVerifier struct {
	user authn.User
	err  error
}

func (s stubVerifier) Verify(context.Context, string) (authn.User, error) {
	return s.user, s.err
}

func testCfg() config.Config {
	return config.Config{
		CORSOrigins: []string{"http://localhost:3000"},
		Audience:    "authenticated",
	}
}

func silentLog() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestHealth(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["status"] != "ok" {
		t.Fatalf("body=%v", body)
	}
}

func TestReadyOK(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/ready", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestReadyUnavailable(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{}, stubPing{err: errors.New("down")}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/ready", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status=%d", rec.Code)
	}
}

func TestMeUnauthorized(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{err: authn.ErrInvalidToken}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status=%d", rec.Code)
	}
	var body map[string]string
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	if body["error"] != "Unauthorized" {
		t.Fatalf("body=%v", body)
	}
}

func TestMeAuthorized(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{user: authn.User{ID: "user-1", Email: "a@b.c"}}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["id"] != "user-1" || body["email"] != "a@b.c" {
		t.Fatalf("body=%v", body)
	}
}

func TestRequestIDHonoredAndEchoed(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("X-Request-ID", "req-123")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Header().Get("X-Request-ID") != "req-123" {
		t.Fatalf("request id=%q", rec.Header().Get("X-Request-ID"))
	}
}

func TestRequestIDGenerated(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Header().Get("X-Request-ID") == "" {
		t.Fatal("expected generated request id")
	}
}

func TestPanicRecovery(t *testing.T) {
	h := newServer(testCfg(), stubVerifier{}, stubPing{}, silentLog(), Services{}, true).routes()
	req := httptest.NewRequest(http.MethodGet, "/__test/panic", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "test panic") {
		t.Fatalf("must not leak panic: %s", rec.Body.String())
	}
}

func TestCORSAllowsConfiguredOrigin(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("Origin", "http://localhost:3000")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d", rec.Code)
	}
	if rec.Header().Get("Access-Control-Allow-Origin") != "http://localhost:3000" {
		t.Fatalf("acao=%q", rec.Header().Get("Access-Control-Allow-Origin"))
	}
}

func TestCORSMissingOriginStillOK(t *testing.T) {
	h := NewHandler(testCfg(), stubVerifier{}, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d", rec.Code)
	}
}

func TestMeWithRealJWKSToken(t *testing.T) {
	env := newHTTPJWKS(t)
	v := env.verifier(t)
	h := NewHandler(testCfg(), v, stubPing{}, silentLog())
	req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
	req.Header.Set("Authorization", "Bearer "+env.token(t))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
}
