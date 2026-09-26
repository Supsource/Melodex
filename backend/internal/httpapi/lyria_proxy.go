package httpapi

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/lyria"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

const instrumentGenerateBodyLimit = 1 << 20

type instrumentGenerateRequest struct {
	Prompt         string `json:"prompt"`
	GenerationMode string `json:"generationMode"`
}

func (s *Server) handleInstrumentGenerate(w http.ResponseWriter, r *http.Request) {
	user, ok := UserFromContext(r.Context())
	if !ok {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return
	}
	if strings.TrimSpace(s.cfg.OpenRouterAPIKey) == "" {
		writeError(w, r, http.StatusServiceUnavailable, "AI unavailable")
		return
	}

	limited := http.MaxBytesReader(w, r.Body, instrumentGenerateBodyLimit)
	raw, err := io.ReadAll(limited)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid body")
		return
	}
	var body instrumentGenerateRequest
	if json.Unmarshal(raw, &body) != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	prompt := strings.TrimSpace(body.Prompt)
	if prompt == "" {
		writeError(w, r, http.StatusBadRequest, "prompt is required")
		return
	}
	generationMode := strings.TrimSpace(body.GenerationMode)
	switch generationMode {
	case "", "midi", "wav", "instrument_only", "instrument_vocals", "stems":
	default:
		writeError(w, r, http.StatusBadRequest, "invalid generation mode")
		return
	}
	if s.svc.Usage == nil || s.svc.Billing == nil {
		writeError(w, r, http.StatusServiceUnavailable, "not ready")
		return
	}
	userID, err := uuid.Parse(user.ID)
	if err != nil {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return
	}

	model := s.cfg.OpenRouterLyriaModel
	if strings.TrimSpace(model) == "" {
		model = lyria.DefaultModel
	}
	requestID := RequestIDFromContext(r.Context())
	started := time.Now()
	s.log.Info("lyria_request_started",
		"request_id", requestID,
		"model", model,
		"generation_mode", generationMode,
	)

	if _, err := s.svc.Billing.EffectiveEntitlement(r.Context(), userID); err != nil {
		writeError(w, r, http.StatusInternalServerError, "internal server error")
		return
	}
	hold := uuid.New()
	if err := s.svc.Usage.Transact(r.Context(), func(ctx context.Context) error {
		return s.svc.Usage.Reserve(ctx, userID, uuid.Nil, usage.MeterSong, "reserve:song:"+hold.String())
	}); err != nil {
		s.writeDomainError(w, r, err)
		return
	}
	release := func() {
		_ = s.svc.Usage.Transact(r.Context(), func(ctx context.Context) error {
			return s.svc.Usage.Release(ctx, userID, uuid.Nil, usage.MeterSong, "release:song:"+hold.String())
		})
	}

	provider := lyria.NewOpenRouterLyriaProvider(
		s.cfg.OpenRouterBaseURL,
		s.cfg.OpenRouterAPIKey,
		model,
		s.cfg.OpenRouterLyriaTimeout,
	)
	result, err := provider.Generate(r.Context(), prompt)
	if err != nil {
		release()
		failure := lyria.FailureReason(err)
		s.log.Error("lyria_generation_failed",
			"request_id", requestID,
			"model", model,
			"reason", failure.Reason,
			"kind", failure.Kind,
		)
		message := "upstream unavailable"
		if failure.Kind == lyria.ErrKindMissingAudio {
			message = "The music model didn't return audio. Try again."
		}
		s.recordAI(r, userID, true, aiMeta("lyria", "song_generation", model, prompt, failure.Reason, started))
		writeError(w, r, http.StatusBadGateway, message)
		return
	}
	if err := s.svc.Usage.Transact(r.Context(), func(ctx context.Context) error {
		return s.svc.Usage.Commit(ctx, userID, uuid.Nil, usage.MeterSong, "commit:song:"+hold.String())
	}); err != nil {
		release()
		writeError(w, r, http.StatusInternalServerError, "internal server error")
		return
	}

	s.log.Info("lyria_generation_completed",
		"request_id", requestID,
		"model", model,
		"audio_bytes", len(result.Audio),
		"mime", result.MimeType,
	)
	meta := aiMeta("lyria", "song_generation", model, prompt, "", started)
	meta["meter"] = "song"
	s.recordAI(r, userID, false, meta)
	writeJSON(w, r, http.StatusOK, map[string]any{
		"mimeType":    result.MimeType,
		"audioBase64": base64.StdEncoding.EncodeToString(result.Audio),
	})
}
