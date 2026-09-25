package mirelo

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type Client struct {
	BaseURL              string
	APIKey               string
	Timeout              time.Duration
	PollInterval         time.Duration
	MaxTranscriptSeconds int
	HTTP                 *http.Client
	Sleep                func(context.Context, time.Duration) error
}

type TranscribeInput struct {
	Audio             []byte
	ContentType       string
	DurationMS        int
	BPM               float64
	InstrumentHint    string
	AllParts          bool
	PerformanceTiming bool
}

type Result struct {
	Notes              []Note            `json:"notes"`
	Parts              []ArrangementPart `json:"parts,omitempty"`
	MIDIFailed         bool              `json:"midiFailed"`
	SkipReason         string            `json:"skipReason,omitempty"`
	TranscriptionJobID string            `json:"transcriptionJobId,omitempty"`
	TimingApplied      string            `json:"timingApplied,omitempty"`
	TempoBPM           float64           `json:"tempoBpm,omitempty"`
	HintMatched        bool              `json:"-"`
}

type assetCreateResponse struct {
	AssetID   string `json:"asset_id"`
	UploadURL string `json:"upload_url"`
}

type jobCreateResponse struct {
	JobID       string `json:"job_id"`
	JobURL      string `json:"job_url"`
	EstimatedMS int    `json:"estimated_ms"`
}

type preflightResponse struct {
	BillingMode       string  `json:"billing_mode"`
	CreditShortfall   int     `json:"credit_shortfall"`
	RecoveryAction    *string `json:"recovery_action"`
	ProvisioningState *string `json:"provisioning_state"`
	Credits           int     `json:"credits"`
	CreditsRequired   int     `json:"credits_required"`
	EstimatedMS       int     `json:"estimated_ms"`
}

type apiError struct {
	Code       string `json:"code"`
	Message    string `json:"message"`
	HTTPStatus int    `json:"http_status"`
}

type jobPollResponse struct {
	JobID  string          `json:"job_id"`
	Status string          `json:"status"`
	Notes  json.RawMessage `json:"notes"`
	Result *struct {
		MIDIURL         string    `json:"midi_url"`
		Notes           []rawNote `json:"notes"`
		DurationSeconds float64   `json:"duration_seconds"`
		NoteCount       int       `json:"note_count"`
		TempoBPM        float64   `json:"tempo_bpm"`
		Timing          *struct {
			Requested string `json:"requested"`
			Applied   string `json:"applied"`
		} `json:"timing"`
	} `json:"result"`
	Error *apiError `json:"error"`
}

func New(baseURL, apiKey string, timeout time.Duration, maxSeconds int, pollInterval time.Duration) *Client {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = DefaultBaseURL
	}
	if timeout <= 0 {
		timeout = DefaultPollTimeout
	}
	if maxSeconds <= 0 {
		maxSeconds = DefaultMaxTranscriptionSeconds
	}
	if pollInterval <= 0 {
		pollInterval = DefaultPollInterval
	}
	if pollInterval < time.Second {
		pollInterval = time.Second
	}
	if pollInterval > 2*time.Second {
		pollInterval = 2 * time.Second
	}
	return &Client{
		BaseURL:              strings.TrimRight(baseURL, "/"),
		APIKey:               strings.TrimSpace(apiKey),
		Timeout:              timeout,
		PollInterval:         pollInterval,
		MaxTranscriptSeconds: maxSeconds,
		HTTP:                 &http.Client{Timeout: 60 * time.Second},
		Sleep: func(ctx context.Context, d time.Duration) error {
			timer := time.NewTimer(d)
			defer timer.Stop()
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-timer.C:
				return nil
			}
		},
	}
}

func (c *Client) configured() bool {
	return c != nil && c.APIKey != "" && c.BaseURL != ""
}

func failed(reason string) Result {
	return Result{Notes: []Note{}, MIDIFailed: true, SkipReason: reason}
}

func (c *Client) Transcribe(ctx context.Context, input TranscribeInput) (Result, error) {
	if !c.configured() {
		return Result{}, fmt.Errorf("mirelo is not configured")
	}
	if len(input.Audio) == 0 {
		return failed(SkipInvalid), nil
	}
	if len(input.Audio) > maxAudioBytes {
		return failed(SkipInvalid), nil
	}

	durationMS := input.DurationMS
	if wavMS, ok := wavDurationMS(input.Audio); ok {
		durationMS = wavMS
	}
	if durationMS < PreflightDurationMSMin {
		return failed(SkipInvalid), nil
	}
	maxMS := c.MaxTranscriptSeconds * 1000
	if durationMS > maxMS {
		return failed(SkipCap), nil
	}
	if durationMS > PreflightDurationMSMax {
		return failed(SkipCap), nil
	}

	if err := c.preflight(ctx, durationMS); err != nil {
		switch err.Error() {
		case SkipPreflight:
			return failed(SkipPreflight), nil
		case SkipInvalid:
			return failed(SkipInvalid), nil
		default:
			return failed(SkipUpstream), nil
		}
	}

	assetID, err := c.uploadAsset(ctx, input.Audio, input.ContentType)
	if err != nil {
		return failed(SkipUpstream), nil
	}

	jobID, jobURL, err := c.createJob(ctx, assetID, input)
	if err != nil {
		return failed(SkipUpstream), nil
	}

	pollCtx, cancel := context.WithTimeout(ctx, c.Timeout)
	defer cancel()
	job, err := c.pollJob(pollCtx, jobID, jobURL)
	if err != nil {
		if pollCtx.Err() != nil || strings.Contains(err.Error(), SkipTimeout) {
			return failed(SkipTimeout), nil
		}
		if strings.Contains(err.Error(), SkipInvalid) {
			return failed(SkipInvalid), nil
		}
		return failed(SkipUpstream), nil
	}

	if job.Result == nil {
		return failed(SkipInvalid), nil
	}
	timingApplied := ""
	tempoBPM := job.Result.TempoBPM
	if job.Result.Timing != nil {
		timingApplied = job.Result.Timing.Applied
	}
	if input.AllParts {
		parts := ArrangementParts(job.Result.Notes)
		if len(parts) == 0 {
			out := failed(SkipEmpty)
			out.TranscriptionJobID = strings.TrimSpace(job.JobID)
			out.TimingApplied = timingApplied
			out.TempoBPM = tempoBPM
			return out, nil
		}
		return Result{
			Notes:              []Note{},
			Parts:              parts,
			MIDIFailed:         false,
			TranscriptionJobID: strings.TrimSpace(job.JobID),
			TimingApplied:      timingApplied,
			TempoBPM:           tempoBPM,
		}, nil
	}
	selected, _, ok := SelectPart(job.Result.Notes, input.InstrumentHint)
	if !ok || len(selected) == 0 {
		out := failed(SkipEmpty)
		out.TranscriptionJobID = strings.TrimSpace(job.JobID)
		return out, nil
	}

	return Result{
		Notes:              toPublicNotes(selected),
		MIDIFailed:         false,
		TranscriptionJobID: strings.TrimSpace(job.JobID),
		TimingApplied:      timingApplied,
		TempoBPM:           tempoBPM,
	}, nil
}

func (c *Client) preflight(ctx context.Context, durationMS int) error {
	u, err := url.Parse(c.BaseURL + PathPreflight)
	if err != nil {
		return err
	}
	q := u.Query()
	q.Set("duration_ms", strconv.Itoa(durationMS))
	u.RawQuery = q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return err
	}
	c.authJSON(req)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return err
	}
	if res.StatusCode >= 300 {
		return fmt.Errorf("mirelo preflight http %d", res.StatusCode)
	}
	var body preflightResponse
	if json.Unmarshal(raw, &body) != nil {
		return fmt.Errorf("%s", SkipInvalid)
	}
	if !preflightAffordable(body) {
		return fmt.Errorf("%s", SkipPreflight)
	}
	return nil
}

func preflightAffordable(body preflightResponse) bool {
	if strings.EqualFold(strings.TrimSpace(body.BillingMode), billingUnmetered) {
		return true
	}
	if body.ProvisioningState == nil || !strings.EqualFold(strings.TrimSpace(*body.ProvisioningState), provisioningReady) {
		return false
	}
	if body.RecoveryAction != nil && strings.TrimSpace(*body.RecoveryAction) != "" {
		return false
	}
	return body.CreditShortfall == 0
}

func (c *Client) uploadAsset(ctx context.Context, audio []byte, contentType string) (string, error) {
	mime := strings.TrimSpace(contentType)
	if mime == "" {
		mime = "audio/wav"
	}
	body, _ := json.Marshal(map[string]string{"content_type": mime})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+PathAssets, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	c.authJSON(req)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if res.StatusCode >= 300 {
		return "", fmt.Errorf("mirelo assets http %d", res.StatusCode)
	}
	var created assetCreateResponse
	if json.Unmarshal(raw, &created) != nil || strings.TrimSpace(created.AssetID) == "" || strings.TrimSpace(created.UploadURL) == "" {
		return "", fmt.Errorf("%s", SkipInvalid)
	}
	put, err := http.NewRequestWithContext(ctx, http.MethodPut, created.UploadURL, bytes.NewReader(audio))
	if err != nil {
		return "", err
	}
	put.Header.Set("Content-Type", mime)
	putRes, err := c.HTTP.Do(put)
	if err != nil {
		return "", err
	}
	defer putRes.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(putRes.Body, 1<<20))
	if putRes.StatusCode >= 300 {
		return "", fmt.Errorf("mirelo upload http %d", putRes.StatusCode)
	}
	return created.AssetID, nil
}

func (c *Client) createJob(ctx context.Context, assetID string, input TranscribeInput) (jobID, jobURL string, err error) {
	payload := map[string]any{
		"audio": map[string]any{
			"type":     sourceTypeAsset,
			"asset_id": assetID,
		},
	}
	if input.PerformanceTiming {
		payload["timing"] = timingPerformance
	} else {
		payload["timing"] = timingQuantized
		if input.BPM >= 30 && input.BPM <= 300 {
			payload["tempo"] = map[string]any{
				"mode": tempoModeFixed,
				"bpm":  input.BPM,
			}
		}
	}
	if instruments := requestInstrumentsForHint(input.InstrumentHint); len(instruments) > 0 {
		payload["instruments"] = instruments
	}
	body, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+PathJobs, bytes.NewReader(body))
	if err != nil {
		return "", "", err
	}
	c.authJSON(req)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return "", "", err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return "", "", err
	}
	if res.StatusCode >= 300 {
		return "", "", fmt.Errorf("mirelo jobs http %d", res.StatusCode)
	}
	var created jobCreateResponse
	if json.Unmarshal(raw, &created) != nil || strings.TrimSpace(created.JobID) == "" {
		return "", "", fmt.Errorf("%s", SkipInvalid)
	}
	return created.JobID, created.JobURL, nil
}

func (c *Client) pollJob(ctx context.Context, jobID, jobURL string) (jobPollResponse, error) {
	endpoint := c.resolveJobURL(jobID, jobURL)
	for {
		if err := ctx.Err(); err != nil {
			return jobPollResponse{}, fmt.Errorf("%s", SkipTimeout)
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return jobPollResponse{}, err
		}
		c.authJSON(req)
		res, err := c.HTTP.Do(req)
		if err != nil {
			return jobPollResponse{}, err
		}
		raw, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
		res.Body.Close()
		if err != nil {
			return jobPollResponse{}, err
		}
		if res.StatusCode >= 300 {
			return jobPollResponse{}, fmt.Errorf("mirelo poll http %d", res.StatusCode)
		}
		var job jobPollResponse
		if json.Unmarshal(raw, &job) != nil {
			return jobPollResponse{}, fmt.Errorf("%s", SkipInvalid)
		}
		switch strings.TrimSpace(job.Status) {
		case jobStatusSucceeded:
			if job.Result == nil {
				return jobPollResponse{}, fmt.Errorf("%s", SkipInvalid)
			}
			return job, nil
		case jobStatusErrored:
			return jobPollResponse{}, fmt.Errorf("%s", SkipUpstream)
		case jobStatusProcessing:
			// Provisional notes are not committed.
		default:
			return jobPollResponse{}, fmt.Errorf("%s", SkipInvalid)
		}
		if err := c.Sleep(ctx, c.PollInterval); err != nil {
			return jobPollResponse{}, fmt.Errorf("%s", SkipTimeout)
		}
	}
}

func (c *Client) resolveJobURL(jobID, jobURL string) string {
	fallback := c.BaseURL + PathJobs + "/" + jobID
	jobURL = strings.TrimSpace(jobURL)
	if jobURL == "" {
		return fallback
	}
	if strings.HasPrefix(jobURL, "/") {
		if !strings.HasPrefix(jobURL, "/v2/audio-to-midi/") {
			return fallback
		}
		return c.BaseURL + jobURL
	}
	parsed, err := url.Parse(jobURL)
	if err != nil || parsed.Host == "" {
		return fallback
	}
	base, err := url.Parse(c.BaseURL)
	if err != nil || !strings.EqualFold(parsed.Host, base.Host) {
		return fallback
	}
	if !strings.HasPrefix(parsed.Path, "/v2/audio-to-midi/") {
		return fallback
	}
	return parsed.String()
}

func (c *Client) authJSON(req *http.Request) {
	req.Header.Set("Authorization", "Bearer "+c.APIKey)
	req.Header.Set("Accept", "application/json")
	if req.Method == http.MethodPost || req.Method == http.MethodPut || req.Method == http.MethodPatch {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("User-Agent", "Melodex-Control-Plane/1.0 (+https://www.melodexstudio.com)")
}
