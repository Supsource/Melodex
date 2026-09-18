package httpapi

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/Supsource/Melodex/backend/internal/picsart"
)

const instrumentGenerateBodyLimit = 1 << 20

type instrumentGenerateRequest struct {
	Prompt string `json:"prompt"`
	Model  string `json:"model"`
}

func (s *Server) handleInstrumentGenerate(w http.ResponseWriter, r *http.Request) {
	if _, ok := UserFromContext(r.Context()); !ok {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return
	}
	if strings.TrimSpace(s.cfg.PicsartAPIKey) == "" {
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

	model := strings.TrimSpace(body.Model)
	if model == "" {
		model = s.cfg.PicsartLyriaModel
	}
	client := picsart.New(s.cfg.PicsartBaseURL, s.cfg.PicsartAPIKey, model, s.cfg.PicsartLyriaTimeout)
	ctx, cancel := context.WithTimeout(r.Context(), s.cfg.PicsartLyriaTimeout)
	defer cancel()

	result, err := client.Generate(ctx, prompt)
	if err != nil {
		s.log.Error("lyria_generate",
			"request_id", RequestIDFromContext(r.Context()),
			"err", err.Error(),
		)
		writeError(w, r, http.StatusBadGateway, "upstream unavailable")
		return
	}

	writeJSON(w, r, http.StatusOK, map[string]any{
		"mimeType":    result.MimeType,
		"audioBase64": base64.StdEncoding.EncodeToString(result.Audio),
		"taskId":      result.TaskID,
		"model":       result.Model,
	})
}
