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

	"github.com/Supsource/Melodex/backend/internal/mirelo"
)

const instrumentTranscribeBodyLimit = 20 << 20

type instrumentTranscribeRequest struct {
	AudioBase64        string  `json:"audioBase64"`
	MimeType           string  `json:"mimeType"`
	DurationMS         int     `json:"durationMs"`
	ExpectedDurationMS int     `json:"expectedDurationMs"`
	Bars               int     `json:"bars"`
	BPM                float64 `json:"bpm"`
	BeatsPerBar        int     `json:"beatsPerBar"`
	InstrumentHint     string  `json:"instrumentHint"`
	AllParts           bool    `json:"allParts"`
	PerformanceTiming  bool    `json:"performanceTiming"`
}

type instrumentTranscribeResponse struct {
	Notes              []mirelo.Note            `json:"notes"`
	Parts              []mirelo.ArrangementPart `json:"parts,omitempty"`
	MIDIFailed         bool                     `json:"midiFailed"`
	SkipReason         string                   `json:"skipReason,omitempty"`
	TranscriptionJobID string                   `json:"transcriptionJobId,omitempty"`
	TimingApplied      string                   `json:"timingApplied,omitempty"`
	TempoBPM           float64                  `json:"tempoBpm,omitempty"`
}

func (s *Server) handleInstrumentTranscribe(w http.ResponseWriter, r *http.Request) {
	user, ok := UserFromContext(r.Context())
	if !ok {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return
	}
	userID, _ := uuid.Parse(user.ID)
	started := time.Now()
	if strings.TrimSpace(s.cfg.MireloAPIKey) == "" {
		writeError(w, r, http.StatusServiceUnavailable, "AI unavailable")
		return
	}

	limited := http.MaxBytesReader(w, r.Body, instrumentTranscribeBodyLimit)
	raw, err := io.ReadAll(limited)
	if err != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid body")
		return
	}
	var body instrumentTranscribeRequest
	if json.Unmarshal(raw, &body) != nil {
		writeError(w, r, http.StatusBadRequest, "Invalid JSON")
		return
	}
	audio, err := base64.StdEncoding.DecodeString(strings.TrimSpace(body.AudioBase64))
	if err != nil || len(audio) == 0 {
		writeError(w, r, http.StatusBadRequest, "audio is required")
		return
	}

	maxSeconds := s.cfg.MireloMaxTranscriptionSeconds
	if maxSeconds <= 0 {
		maxSeconds = mirelo.DefaultMaxTranscriptionSeconds
	}
	timeout := s.cfg.MireloPollTimeout
	if timeout <= 0 {
		timeout = mirelo.DefaultPollTimeout
	}
	client := mirelo.New(s.cfg.MireloBaseURL, s.cfg.MireloAPIKey, timeout, maxSeconds, s.cfg.MireloPollInterval)
	ctx, cancel := context.WithTimeout(r.Context(), timeout)
	defer cancel()
	requestID := RequestIDFromContext(r.Context())
	timingMode := "quantized"
	if body.PerformanceTiming {
		timingMode = "performance"
	}
	s.log.Info("transcription_started",
		"request_id", requestID,
		"audio_bytes", len(audio),
		"instrument", strings.TrimSpace(body.InstrumentHint),
		"timing", timingMode,
	)

	result, err := client.Transcribe(ctx, mirelo.TranscribeInput{
		Audio:             audio,
		ContentType:       strings.TrimSpace(body.MimeType),
		DurationMS:        body.DurationMS,
		BPM:               body.BPM,
		InstrumentHint:    strings.TrimSpace(body.InstrumentHint),
		AllParts:          body.AllParts,
		PerformanceTiming: body.PerformanceTiming,
	})
	if err != nil {
		s.log.Error("transcription_failed",
			"request_id", requestID,
			"reason", "transcription failed",
		)
		s.recordAI(r, userID, true, aiMeta("mirelo", "transcribe", "", "", "transcription failed", started))
		writeJSON(w, r, http.StatusOK, instrumentTranscribeResponse{
			Notes:      []mirelo.Note{},
			MIDIFailed: true,
			SkipReason: mirelo.SkipUpstream,
		})
		return
	}

	partNotes := 0
	for _, part := range result.Parts {
		partNotes += len(part.Notes)
	}
	s.log.Info("transcription_completed",
		"request_id", requestID,
		"notes", len(result.Notes),
		"parts", len(result.Parts),
		"part_notes", partNotes,
		"midi_failed", result.MIDIFailed,
		"skip_reason", result.SkipReason,
	)
	s.recordAI(r, userID, result.MIDIFailed, aiMeta("mirelo", "transcribe", "", "", result.SkipReason, started))
	writeJSON(w, r, http.StatusOK, instrumentTranscribeResponse{
		Notes:              result.Notes,
		Parts:              result.Parts,
		MIDIFailed:         result.MIDIFailed,
		SkipReason:         result.SkipReason,
		TranscriptionJobID: result.TranscriptionJobID,
		TimingApplied:      result.TimingApplied,
		TempoBPM:           result.TempoBPM,
	})
}
