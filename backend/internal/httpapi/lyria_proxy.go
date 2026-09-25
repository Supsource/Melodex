package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/Supsource/Melodex/backend/internal/lyria"
)

const instrumentGenerateBodyLimit = 1 << 20

type instrumentGenerateRequest struct {
	Prompt         string `json:"prompt"`
	GenerationMode string `json:"generationMode"`
}

func (s *Server) handleInstrumentGenerate(w http.ResponseWriter, r *http.Request) {
	if _, ok := UserFromContext(r.Context()); !ok {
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

	model := s.cfg.OpenRouterLyriaModel
	if strings.TrimSpace(model) == "" {
		model = lyria.DefaultModel
	}
	requestID := RequestIDFromContext(r.Context())
	s.log.Info("lyria_request_started",
		"request_id", requestID,
		"model", model,
		"generation_mode", generationMode,
	)

	provider := lyria.NewOpenRouterLyriaProvider(
		s.cfg.OpenRouterBaseURL,
		s.cfg.OpenRouterAPIKey,
		model,
		s.cfg.OpenRouterLyriaTimeout,
	)
	result, err := provider.Generate(r.Context(), prompt)
	if err != nil {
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
		writeError(w, r, http.StatusBadGateway, message)
		return
	}

	s.log.Info("lyria_generation_completed",
		"request_id", requestID,
		"model", model,
		"audio_bytes", len(result.Audio),
		"mime", result.MimeType,
	)
	writeJSON(w, r, http.StatusOK, map[string]any{
		"mimeType":    result.MimeType,
		"audioBase64": base64.StdEncoding.EncodeToString(result.Audio),
	})
}
