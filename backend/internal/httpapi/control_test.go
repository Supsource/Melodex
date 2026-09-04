package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/authn"
	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/credits"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/projects"
	"github.com/Supsource/Melodex/backend/internal/store/memory"
)

func TestControlPlaneHTTP(t *testing.T) {
	db := memory.New()
	creditSvc := credits.New(db)
	products := billing.ProductMap{"pdt_hobby": domain.PlanHobby}
	bill := billing.New(db, creditSvc, products)
	gen := generations.New(db, creditSvc, bill, nil)
	proj := projects.New(db)
	userID := uuid.New()
	h := NewHandlerWithServices(testCfg(), stubVerifier{user: authn.User{ID: userID.String(), Email: "a@b.c"}}, stubPing{}, silentLog(), Services{
		Billing:     bill,
		Credits:     creditSvc,
		Generations: gen,
		Projects:    proj,
		WebhookKey:  "whsec_dGVzdA==",
	})

	req := httptest.NewRequest(http.MethodGet, "/v1/me/entitlements", nil)
	req.Header.Set("Authorization", "Bearer x")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("entitlements %d %s", rec.Code, rec.Body.String())
	}

	end := time.Now().Add(48 * time.Hour)
	if err := bill.PersistSubscription(req.Context(), userID, billing.DodoSubscription{
		SubscriptionID:  "sub_http",
		ProductID:       "pdt_hobby",
		Status:          "active",
		NextBillingDate: &end,
		CustomerID:      "cus_http",
	}); err != nil {
		t.Fatal(err)
	}

	req = httptest.NewRequest(http.MethodPost, "/v1/generations", bytes.NewBufferString(`{"provider":"local"}`))
	req.Header.Set("Authorization", "Bearer x")
	req.Header.Set("content-type", "application/json")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("create gen %d %s", rec.Code, rec.Body.String())
	}
	var created map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &created)
	id, _ := created["id"].(string)

	req = httptest.NewRequest(http.MethodPost, "/v1/generations/"+id+"/complete", nil)
	req.Header.Set("Authorization", "Bearer x")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("complete %d %s", rec.Code, rec.Body.String())
	}

	req = httptest.NewRequest(http.MethodPost, "/v1/projects", bytes.NewBufferString(`{"name":"Demo","localProjectId":"loc-1"}`))
	req.Header.Set("Authorization", "Bearer x")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("project %d %s", rec.Code, rec.Body.String())
	}

	req = httptest.NewRequest(http.MethodGet, "/v1/me/credits", nil)
	req.Header.Set("Authorization", "Bearer x")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("credits %d %s", rec.Code, rec.Body.String())
	}

	req = httptest.NewRequest(http.MethodPost, "/v1/billing/checkout", bytes.NewBufferString(`{"planId":"hobby"}`))
	req.Header.Set("Authorization", "Bearer x")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("checkout without dodo client should 503, got %d", rec.Code)
	}
}
