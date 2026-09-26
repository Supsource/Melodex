package httpapi

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/authn"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
)

func TestProductEventsRejectHeartbeatAndRecordSession(t *testing.T) {
	db := memory.New()
	userID := uuid.New()
	h := NewHandlerWithServices(testCfg(), stubVerifier{user: authn.User{ID: userID.String()}}, stubPing{}, silentLog(), Services{
		Analytics: db,
	})

	req := httptest.NewRequest(http.MethodPost, "/v1/events", bytes.NewBufferString(`{"eventName":"session_heartbeat","sessionId":"abc"}`))
	req.Header.Set("Authorization", "Bearer x")
	req.Header.Set("content-type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("heartbeat status=%d body=%s", rec.Code, rec.Body.String())
	}
	if len(db.ProductEvents()) != 0 {
		t.Fatal("heartbeat was stored")
	}

	req = httptest.NewRequest(http.MethodPost, "/v1/events", bytes.NewBufferString(`{"eventName":"session_started","sessionId":"sess-1"}`))
	req.Header.Set("Authorization", "Bearer x")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("session status=%d body=%s", rec.Code, rec.Body.String())
	}
	events := db.ProductEvents()
	if len(events) != 1 || events[0].EventName != "session_started" || events[0].UserID != userID {
		t.Fatalf("events=%+v", events)
	}

	req = httptest.NewRequest(http.MethodPost, "/v1/presence", bytes.NewBufferString(`{"sessionId":"sess-1","activity":"idle"}`))
	req.Header.Set("Authorization", "Bearer x")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("presence status=%d body=%s", rec.Code, rec.Body.String())
	}
	row, ok := db.Presence(userID)
	if !ok || row.Activity != "idle" || row.SessionID != "sess-1" {
		t.Fatalf("presence=%+v ok=%v", row, ok)
	}
	if len(db.ProductEvents()) != 1 {
		t.Fatal("presence wrote a product event")
	}
}

func TestProductEventUserIDComesFromJWT(t *testing.T) {
	db := memory.New()
	userID := uuid.New()
	other := uuid.New()
	h := NewHandlerWithServices(testCfg(), stubVerifier{user: authn.User{ID: userID.String()}}, stubPing{}, silentLog(), Services{
		Analytics: db,
	})
	body := `{"eventName":"app_opened","sessionId":"sess-1","userId":"` + other.String() + `"}`
	req := httptest.NewRequest(http.MethodPost, "/v1/events", bytes.NewBufferString(body))
	req.Header.Set("Authorization", "Bearer x")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("spoof status=%d body=%s", rec.Code, rec.Body.String())
	}
	if len(db.ProductEvents()) != 0 {
		t.Fatal("spoofed user id was stored")
	}

	req = httptest.NewRequest(http.MethodPost, "/v1/events", bytes.NewBufferString(`{"eventName":"app_opened","sessionId":"sess-1"}`))
	req.Header.Set("Authorization", "Bearer x")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	if db.ProductEvents()[0].UserID != userID {
		t.Fatalf("stored user %s, jwt user %s", db.ProductEvents()[0].UserID, userID)
	}
}

func TestClientErrorMetadataIsRedacted(t *testing.T) {
	db := memory.New()
	userID := uuid.New()
	h := NewHandlerWithServices(testCfg(), stubVerifier{user: authn.User{ID: userID.String()}}, stubPing{}, silentLog(), Services{
		Analytics: db,
	})
	body := `{"eventName":"error_occurred","sessionId":"sess-1","metadata":{"source":"renderer","message":"playback failed for ada@example.com","stack":"secret"}}`
	req := httptest.NewRequest(http.MethodPost, "/v1/events", bytes.NewBufferString(body))
	req.Header.Set("Authorization", "Bearer x")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	meta := string(db.ProductEvents()[0].Metadata)
	if contains(meta, "ada@example.com") || contains(meta, "secret") {
		t.Fatalf("metadata leaked: %s", meta)
	}
	if !contains(meta, "renderer") || !contains(meta, "fingerprint") {
		t.Fatalf("metadata=%s", meta)
	}
}

func contains(s, sub string) bool {
	return len(sub) == 0 || (len(s) >= len(sub) && (s == sub || indexOf(s, sub) >= 0))
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
