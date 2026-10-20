package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/dodo"
	"github.com/Supsource/Melodex/backend/internal/domain"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/projects"
	"github.com/Supsource/Melodex/backend/internal/store"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

func (s *Server) userUUID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	user, ok := UserFromContext(r.Context())
	if !ok {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return uuid.Nil, false
	}
	id, err := uuid.Parse(user.ID)
	if err != nil {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return uuid.Nil, false
	}
	return id, true
}

func rfc3339(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := t.UTC().Format(time.RFC3339)
	return &s
}

type entitlementJSON struct {
	PlanID                   domain.PlanID        `json:"planId"`
	Entitled                 bool                 `json:"entitled"`
	Status                   domain.BillingStatus `json:"status"`
	CurrentPeriodEnd         *string              `json:"currentPeriodEnd"`
	CancelAtPeriodEnd        bool                 `json:"cancelAtPeriodEnd"`
	GenerationLimit          int                  `json:"generationLimit"`
	MidiGenerationLimit      int                  `json:"midiGenerationLimit"`
	EditLimit                int                  `json:"editLimit"`
	MaxTracks                *int                 `json:"maxTracks"`
	GenerationsUsed          int64                `json:"generationsUsed"`
	GenerationsRemaining     int64                `json:"generationsRemaining"`
	GenerationsReserved      int64                `json:"generationsReserved"`
	MidiGenerationsUsed      int64                `json:"midiGenerationsUsed"`
	MidiGenerationsRemaining int64                `json:"midiGenerationsRemaining"`
	MidiGenerationsReserved  int64                `json:"midiGenerationsReserved"`
	EditsUsed                int64                `json:"editsUsed"`
	EditsRemaining           int64                `json:"editsRemaining"`
	EditsReserved            int64                `json:"editsReserved"`
}

func (s *Server) handleEntitlements(w http.ResponseWriter, r *http.Request) {
	id, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	if s.svc.Billing == nil {
		writeError(w, r, http.StatusServiceUnavailable, "not ready")
		return
	}
	ent, err := s.svc.Billing.EffectiveEntitlement(r.Context(), id)
	if err != nil {
		writeError(w, r, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, r, http.StatusOK, entitlementJSON{
		PlanID:                   ent.PlanID,
		Entitled:                 ent.Entitled,
		Status:                   ent.Status,
		CurrentPeriodEnd:         rfc3339(ent.CurrentPeriodEnd),
		CancelAtPeriodEnd:        ent.CancelAtPeriodEnd,
		GenerationLimit:          ent.GenerationLimit,
		MidiGenerationLimit:      ent.MidiGenerationLimit,
		EditLimit:                ent.EditLimit,
		MaxTracks:                ent.MaxTracks,
		GenerationsUsed:          ent.GenerationsUsed,
		GenerationsRemaining:     ent.GenerationsRemaining,
		GenerationsReserved:      ent.GenerationsReserved,
		MidiGenerationsUsed:      ent.MidiGenerationsUsed,
		MidiGenerationsRemaining: ent.MidiGenerationsRemaining,
		MidiGenerationsReserved:  ent.MidiGenerationsReserved,
		EditsUsed:                ent.EditsUsed,
		EditsRemaining:           ent.EditsRemaining,
		EditsReserved:            ent.EditsReserved,
	})
}

func (s *Server) handleCredits(w http.ResponseWriter, r *http.Request) {
	id, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	if s.svc.Usage == nil {
		writeError(w, r, http.StatusServiceUnavailable, "not ready")
		return
	}
	bal, err := s.svc.Usage.Balance(r.Context(), id)
	if err != nil {
		writeError(w, r, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, r, http.StatusOK, bal)
}

func (s *Server) handleUsage(w http.ResponseWriter, r *http.Request) {
	id, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	if s.svc.Billing == nil {
		writeError(w, r, http.StatusServiceUnavailable, "not ready")
		return
	}
	events, err := s.svc.Billing.ListUsage(r.Context(), id)
	if err != nil {
		writeError(w, r, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]any{"events": events})
}

func (s *Server) handleCheckout(w http.ResponseWriter, r *http.Request) {
	user, ok := UserFromContext(r.Context())
	if !ok {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return
	}
	userID, err := uuid.Parse(user.ID)
	if err != nil {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return
	}
	if s.svc.Dodo == nil || s.svc.Billing == nil {
		writeError(w, r, http.StatusServiceUnavailable, "billing unavailable")
		return
	}
	var body struct {
		PlanID string `json:"planId"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&body); err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	plan := domain.PlanID(body.PlanID)
	if !plan.Paid() {
		writeError(w, r, http.StatusBadRequest, "Invalid plan")
		return
	}
	productID, ok := s.cfg.ProductID(plan)
	if !ok {
		writeError(w, r, http.StatusBadRequest, "Invalid plan")
		return
	}
	if user.Email == "" {
		writeError(w, r, http.StatusBadRequest, "Authenticated user is missing an email")
		return
	}
	customerID, found, err := s.svc.Billing.Customer(r.Context(), userID)
	if err != nil {
		writeError(w, r, http.StatusInternalServerError, "internal server error")
		return
	}
	if !found {
		id, err := s.svc.Dodo.CreateCustomer(r.Context(), user.Email, user.Email, userID.String())
		if err != nil {
			writeError(w, r, http.StatusBadGateway, "Checkout unavailable")
			return
		}
		if err := s.svc.Billing.SaveCustomer(r.Context(), userID, id); err != nil {
			writeError(w, r, http.StatusInternalServerError, "internal server error")
			return
		}
		customerID = id
	}
	url, err := s.svc.Dodo.CreateCheckout(r.Context(), productID, customerID, userID.String(), string(plan))
	if err != nil {
		writeError(w, r, http.StatusBadGateway, "Checkout unavailable")
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]string{"checkoutUrl": url})
}

func (s *Server) handlePortal(w http.ResponseWriter, r *http.Request) {
	id, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	if s.svc.Dodo == nil || s.svc.Billing == nil {
		writeError(w, r, http.StatusServiceUnavailable, "billing unavailable")
		return
	}
	customerID, found, err := s.svc.Billing.Customer(r.Context(), id)
	if err != nil || !found {
		writeError(w, r, http.StatusNotFound, "No billing customer")
		return
	}
	url, err := s.svc.Dodo.CreatePortal(r.Context(), customerID)
	if err != nil {
		writeError(w, r, http.StatusBadGateway, "Portal unavailable")
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]string{"portalUrl": url})
}

func (s *Server) handleDodoWebhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid body")
		return
	}
	if s.svc.WebhookKey == "" || s.svc.Billing == nil {
		writeError(w, r, http.StatusServiceUnavailable, "webhooks unavailable")
		return
	}
	wid := r.Header.Get("webhook-id")
	if err := dodo.VerifySignature(s.svc.WebhookKey, wid, r.Header.Get("webhook-timestamp"), r.Header.Get("webhook-signature"), body); err != nil {
		writeError(w, r, http.StatusUnauthorized, "Invalid signature")
		return
	}
	if wid == "" {
		writeError(w, r, http.StatusBadRequest, "Missing webhook-id")
		return
	}
	var env dodo.Envelope
	if err := json.Unmarshal(body, &env); err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid body")
		return
	}
	inserted, err := s.svc.Billing.RecordWebhook(r.Context(), wid, env.Type, body)
	if err != nil {
		writeError(w, r, http.StatusInternalServerError, "Failed to persist event")
		return
	}
	if !inserted {
		writeJSON(w, r, http.StatusOK, map[string]any{"received": true, "duplicate": true})
		return
	}
	if !dodo.IsSubscriptionEvent(env.Type) {
		writeJSON(w, r, http.StatusOK, map[string]any{"received": true, "applied": false})
		return
	}
	var data dodo.SubscriptionData
	if err := json.Unmarshal(env.Data, &data); err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid body")
		return
	}
	userID, err := s.svc.Billing.ResolveUserID(r.Context(), data.Metadata, data.Customer.CustomerID)
	if err != nil {
		writeError(w, r, http.StatusInternalServerError, "Unmapped subscription")
		return
	}
	sub := billing.DodoSubscription{
		SubscriptionID:          data.SubscriptionID,
		ProductID:               data.ProductID,
		Status:                  data.Status,
		CancelAtNextBillingDate: data.CancelAtNextBillingDate,
		NextBillingDate:         dodo.ParseTime(data.NextBillingDate),
		PreviousBillingDate:     dodo.ParseTime(data.PreviousBillingDate),
		CustomerID:              data.Customer.CustomerID,
		Metadata:                data.Metadata,
	}
	if err := s.svc.Billing.PersistSubscription(r.Context(), userID, sub); err != nil {
		writeError(w, r, http.StatusInternalServerError, "Failed to persist subscription")
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]any{"received": true, "applied": true})
}

func (s *Server) handleCreateGeneration(w http.ResponseWriter, r *http.Request) {
	id, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	if s.svc.Generations == nil {
		writeError(w, r, http.StatusServiceUnavailable, "not ready")
		return
	}
	var body struct {
		Kind           string `json:"kind"`
		Provider       string `json:"provider"`
		RequestHash    string `json:"requestHash"`
		ProjectID      string `json:"projectId"`
		Prompt         string `json:"prompt"`
		Meter          string `json:"meter"`
		Type           string `json:"type"`
		GenerationMode string `json:"generationMode"`
		Operation      string `json:"operation"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&body)
	var projectID *uuid.UUID
	if body.ProjectID != "" {
		p, err := uuid.Parse(body.ProjectID)
		if err != nil {
			writeError(w, r, http.StatusBadRequest, "Invalid JSON")
			return
		}
		projectID = &p
	}
	res, err := s.svc.Generations.Create(r.Context(), generations.CreateInput{
		UserID:         id,
		Kind:           body.Kind,
		Provider:       body.Provider,
		RequestHash:    body.RequestHash,
		ProjectID:      projectID,
		IdempotencyKey: r.Header.Get("Idempotency-Key"),
		Prompt:         body.Prompt,
		GenerationMode: body.GenerationMode,
		Operation:      body.Operation,
	})
	if errors.Is(err, generations.ErrOperationRequired) {
		writeError(w, r, http.StatusBadRequest, err.Error())
		return
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, r, http.StatusOK, jobJSON(res.Job))
}

func (s *Server) handleGetGeneration(w http.ResponseWriter, r *http.Request) {
	userID, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	job, err := s.svc.Generations.Get(r.Context(), userID, id)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, r, http.StatusOK, jobJSON(job))
}

func (s *Server) handleCompleteGeneration(w http.ResponseWriter, r *http.Request) {
	s.finishGeneration(w, r, true)
}

func (s *Server) handleFailGeneration(w http.ResponseWriter, r *http.Request) {
	s.finishGeneration(w, r, false)
}

func (s *Server) finishGeneration(w http.ResponseWriter, r *http.Request, okComplete bool) {
	userID, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	if okComplete {
		err = s.svc.Generations.Complete(r.Context(), userID, id)
	} else {
		var body struct {
			Error string `json:"error"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&body)
		if body.Error == "" {
			body.Error = "failed"
		}
		err = s.svc.Generations.Fail(r.Context(), userID, id, body.Error)
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	job, err := s.svc.Generations.Get(r.Context(), userID, id)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, r, http.StatusOK, jobJSON(job))
}

func (s *Server) handleListProjects(w http.ResponseWriter, r *http.Request) {
	id, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	list, err := s.svc.Projects.List(r.Context(), id)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]any{"projects": list})
}

func (s *Server) handleCreateProject(w http.ResponseWriter, r *http.Request) {
	s.upsertProject(w, r, false)
}

func (s *Server) handleUpsertLocalProject(w http.ResponseWriter, r *http.Request) {
	s.upsertProject(w, r, true)
}

func (s *Server) upsertProject(w http.ResponseWriter, r *http.Request, local bool) {
	id, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	var body struct {
		LocalProjectID string `json:"localProjectId"`
		Name           string `json:"name"`
		BPM            *int   `json:"bpm"`
		Key            string `json:"key"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&body)
	if local {
		body.LocalProjectID = chi.URLParam(r, "localId")
	}
	in := projects.UpsertInput{OwnerID: id, LocalProjectID: body.LocalProjectID, Name: body.Name, BPM: body.BPM, Key: body.Key}
	var p store.Project
	var err error
	if local {
		p, err = s.svc.Projects.UpsertLocal(r.Context(), in)
	} else {
		p, err = s.svc.Projects.Create(r.Context(), in)
	}
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, r, http.StatusOK, p)
}

func (s *Server) handleGetProject(w http.ResponseWriter, r *http.Request) {
	userID, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	p, err := s.svc.Projects.Get(r.Context(), userID, id)
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, r, http.StatusOK, p)
}

func (s *Server) handleUpdateProject(w http.ResponseWriter, r *http.Request) {
	userID, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	var body struct {
		Name string `json:"name"`
		BPM  *int   `json:"bpm"`
		Key  string `json:"key"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&body); err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	p, err := s.svc.Projects.Update(r.Context(), userID, id, projects.UpsertInput{Name: body.Name, BPM: body.BPM, Key: body.Key})
	if err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, r, http.StatusOK, p)
}

func (s *Server) handleDeleteProject(w http.ResponseWriter, r *http.Request) {
	userID, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	if err := s.svc.Projects.Delete(r.Context(), userID, id); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]bool{"deleted": true})
}

func (s *Server) writeDomainError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, r, http.StatusNotFound, "Not found")
	case errors.Is(err, store.ErrForbidden):
		writeError(w, r, http.StatusForbidden, "Forbidden")
	case usage.IsInsufficient(err):
		meter, _ := usage.MeterOf(err)
		var meterErr usage.MeterError
		limit := 0
		plan := domain.PlanFree
		if errors.As(err, &meterErr) {
			limit = meterErr.Limit
			if meterErr.PlanID != "" {
				plan = meterErr.PlanID
			}
		}
		userID := ""
		if user, ok := UserFromContext(r.Context()); ok {
			userID = user.ID
		}
		used := int64(limit) - meterErr.Available
		if used < 0 {
			used = 0
		}
		s.log.Info("allowance_rejected",
			"user_id", userID,
			"plan", string(plan),
			"meter", string(meter),
			"used", used,
			"limit", limit,
			"available", meterErr.Available,
			"reserved", meterErr.Reserved,
			"request_id", RequestIDFromContext(r.Context()),
		)
		writeJSON(w, r, http.StatusPaymentRequired, map[string]string{
			"error":     usage.AllowanceMessage(meter, limit, plan),
			"requestId": RequestIDFromContext(r.Context()),
			"meter":     string(meter),
		})
	case errors.Is(err, store.ErrInvalidTransition):
		writeError(w, r, http.StatusConflict, "Invalid state")
	default:
		writeError(w, r, http.StatusInternalServerError, "internal server error")
	}
}

func jobJSON(job store.GenerationJob) map[string]any {
	return map[string]any{
		"id":            job.ID,
		"status":        job.Status,
		"kind":          job.Kind,
		"meter":         job.Meter,
		"operationType": job.OperationType,
		"provider":      job.Provider,
		"error":         job.ErrorCode,
		"createdAt":     job.CreatedAt,
		"finishedAt":    job.FinishedAt,
	}
}
