package httpapi

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/analytics"
	"github.com/Supsource/Melodex/backend/internal/store"
)

const analyticsBodyLimit = 8 << 10

var clientEventNames = map[string]struct{}{
	"app_opened":       {},
	"session_started":  {},
	"session_ended":    {},
	"project_exported": {},
	"error_occurred":   {},
}

var presenceActivities = map[string]struct{}{
	"idle":       {},
	"generating": {},
	"exporting":  {},
}

type clientEventRequest struct {
	EventName string          `json:"eventName"`
	SessionID string          `json:"sessionId"`
	ProjectID string          `json:"projectId"`
	Metadata  json.RawMessage `json:"metadata"`
}

type presenceRequest struct {
	SessionID string `json:"sessionId"`
	Activity  string `json:"activity"`
}

func (s *Server) handleProductEvent(w http.ResponseWriter, r *http.Request) {
	userID, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	if s.svc.Analytics == nil {
		writeError(w, r, http.StatusServiceUnavailable, "not ready")
		return
	}
	var body clientEventRequest
	if err := decodeAnalyticsBody(w, r, &body); err != nil {
		return
	}
	name := strings.TrimSpace(body.EventName)
	if _, allowed := clientEventNames[name]; !allowed {
		writeError(w, r, http.StatusBadRequest, "unsupported event")
		return
	}
	sessionID, ok := cleanSessionID(body.SessionID)
	if !ok {
		writeError(w, r, http.StatusBadRequest, "invalid session")
		return
	}
	var projectID *uuid.UUID
	if raw := strings.TrimSpace(body.ProjectID); raw != "" {
		id, err := uuid.Parse(raw)
		if err != nil {
			writeError(w, r, http.StatusBadRequest, "invalid project")
			return
		}
		projectID = &id
	}
	meta, err := sanitizeClientMetadata(name, body.Metadata)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid metadata")
		return
	}
	if err := s.svc.Analytics.InsertProductEvent(r.Context(), store.ProductEvent{
		UserID:    userID,
		SessionID: sessionID,
		ProjectID: projectID,
		EventName: name,
		Metadata:  meta,
	}); err != nil {
		s.log.Error("product_event_write", "err", err)
		writeError(w, r, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handlePresence(w http.ResponseWriter, r *http.Request) {
	userID, ok := s.userUUID(w, r)
	if !ok {
		return
	}
	if s.svc.Analytics == nil {
		writeError(w, r, http.StatusServiceUnavailable, "not ready")
		return
	}
	var body presenceRequest
	if err := decodeAnalyticsBody(w, r, &body); err != nil {
		return
	}
	sessionID, ok := cleanSessionID(body.SessionID)
	if !ok {
		writeError(w, r, http.StatusBadRequest, "invalid session")
		return
	}
	activity := strings.TrimSpace(body.Activity)
	if activity == "" {
		activity = "idle"
	}
	if _, allowed := presenceActivities[activity]; !allowed {
		writeError(w, r, http.StatusBadRequest, "invalid activity")
		return
	}
	if err := s.svc.Analytics.TouchPresence(r.Context(), userID, sessionID, activity); err != nil {
		s.log.Error("presence_write", "err", err)
		writeError(w, r, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, r, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) recordAI(r *http.Request, userID uuid.UUID, failed bool, meta map[string]any) {
	if s.svc.Analytics == nil || userID == uuid.Nil {
		return
	}
	name := "ai_action_completed"
	if failed {
		name = "ai_action_failed"
	}
	raw, err := json.Marshal(meta)
	if err != nil {
		return
	}
	if err := s.svc.Analytics.InsertProductEvent(r.Context(), store.ProductEvent{
		UserID:    userID,
		EventName: name,
		Metadata:  raw,
	}); err != nil {
		s.log.Error("ai_event_write", "event", name, "err", err)
	}
}

func decodeAnalyticsBody(w http.ResponseWriter, r *http.Request, dest any) error {
	limited := http.MaxBytesReader(w, r.Body, analyticsBodyLimit)
	defer limited.Close()
	dec := json.NewDecoder(limited)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dest); err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return err
	}
	return nil
}

func cleanSessionID(raw string) (string, bool) {
	id := strings.TrimSpace(raw)
	if id == "" {
		return "", true
	}
	if len(id) > 64 {
		return "", false
	}
	for _, r := range id {
		if (r < 'a' || r > 'z') && (r < 'A' || r > 'Z') && (r < '0' || r > '9') && r != '-' {
			return "", false
		}
	}
	return id, true
}

func sanitizeClientMetadata(eventName string, raw json.RawMessage) (json.RawMessage, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return json.RawMessage(`{}`), nil
	}
	var incoming map[string]any
	if err := json.Unmarshal(raw, &incoming); err != nil {
		return nil, err
	}
	out := map[string]any{}
	switch eventName {
	case "project_exported":
		if format, ok := stringField(incoming, "format"); ok {
			switch format {
			case "wav", "midi", "stems":
				out["format"] = format
			}
		}
		if stems, ok := incoming["stems"].(bool); ok {
			out["stems"] = stems
		}
	case "error_occurred":
		source, _ := stringField(incoming, "source")
		message, _ := stringField(incoming, "message")
		source = clip(source, 40)
		message = analytics.Excerpt(message)
		if source == "" {
			source = "client"
		}
		out["source"] = source
		out["message"] = message
		out["fingerprint"] = fingerprint(source, message)
	}
	encoded, err := json.Marshal(out)
	return encoded, err
}

func stringField(m map[string]any, key string) (string, bool) {
	v, ok := m[key].(string)
	if !ok {
		return "", false
	}
	return strings.TrimSpace(v), true
}

func clip(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}

func fingerprint(source, message string) string {
	normalized := strings.ToLower(strings.Join(strings.Fields(message), " "))
	sum := analytics.Excerpt(source + "|" + normalized)
	if len(sum) > 180 {
		return sum[:180]
	}
	return sum
}

func aiMeta(source, action, model, prompt, errText string, started time.Time) map[string]any {
	meta := map[string]any{
		"source":    source,
		"action":    action,
		"latencyMs": time.Since(started).Milliseconds(),
	}
	if model != "" {
		meta["model"] = clip(model, 120)
	}
	if excerpt := analytics.Excerpt(prompt); excerpt != "" {
		meta["promptExcerpt"] = excerpt
	}
	if errText != "" {
		meta["error"] = analytics.Excerpt(errText)
	}
	return meta
}
