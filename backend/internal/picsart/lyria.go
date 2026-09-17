package picsart

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const (
	DefaultBaseURL = "https://api.picsart.com"
	DefaultModel   = "lyria-3.5"
	maxAudioBytes  = 30 << 20
	pollInterval   = 2 * time.Second
)

// HTTP envelope documented on https://picsart.com/api-platform/models/lyria-3.5/api
// (not the SDK generate() wrapper). Audio URL is at response.result.url, else
// response.result.items[0].url. Sync execute can exceed ~20s, so callers must submit+poll.

type envelope struct {
	Status   string          `json:"status"`
	Response json.RawMessage `json:"response"`
	Error    json.RawMessage `json:"error"`
}

type taskBody struct {
	ID     string          `json:"id"`
	Status string          `json:"status"`
	Result json.RawMessage `json:"result"`
	Usage  *struct {
		Credits int `json:"credits"`
	} `json:"usage"`
	Error string `json:"error"`
}

type assetResult struct {
	URL      string `json:"url"`
	MimeType string `json:"mimeType"`
	Model    string `json:"model"`
	Items    []struct {
		URL string `json:"url"`
	} `json:"items"`
}

type Client struct {
	BaseURL string
	APIKey  string
	Model   string
	Timeout time.Duration
	HTTP    *http.Client
}

type GenerateResult struct {
	Audio    []byte
	MimeType string
	TaskID   string
	Model    string
}

func New(baseURL, apiKey, model string, timeout time.Duration) *Client {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = DefaultBaseURL
	}
	if strings.TrimSpace(model) == "" {
		model = DefaultModel
	}
	if timeout <= 0 {
		timeout = 240 * time.Second
	}
	return &Client{
		BaseURL: strings.TrimRight(baseURL, "/"),
		APIKey:  strings.TrimSpace(apiKey),
		Model:   model,
		Timeout: timeout,
		HTTP:    &http.Client{Timeout: timeout},
	}
}

func (c *Client) configured() bool {
	return c != nil && c.APIKey != "" && c.BaseURL != ""
}

func (c *Client) Generate(ctx context.Context, prompt string) (GenerateResult, error) {
	if !c.configured() {
		return GenerateResult{}, fmt.Errorf("picsart is not configured")
	}
	prompt = strings.TrimSpace(prompt)
	if prompt == "" {
		return GenerateResult{}, fmt.Errorf("prompt is required")
	}

	taskID, err := c.submit(ctx, prompt)
	if err != nil {
		return GenerateResult{}, err
	}

	deadline := time.Now().Add(c.Timeout)
	for {
		if time.Now().After(deadline) {
			return GenerateResult{}, fmt.Errorf("lyria timed out")
		}
		status, result, err := c.poll(ctx, taskID)
		if err != nil {
			return GenerateResult{}, err
		}
		switch strings.ToUpper(status) {
		case "COMPLETED":
			url, mime := AudioURLFromResult(result)
			if url == "" {
				return GenerateResult{}, fmt.Errorf("lyria result missing audio url")
			}
			audio, resolvedMime, err := c.download(ctx, url, mime)
			if err != nil {
				return GenerateResult{}, err
			}
			model := c.Model
			var parsed assetResult
			if json.Unmarshal(result, &parsed) == nil && strings.TrimSpace(parsed.Model) != "" {
				model = parsed.Model
			}
			return GenerateResult{Audio: audio, MimeType: resolvedMime, TaskID: taskID, Model: model}, nil
		case "FAILED":
			return GenerateResult{}, fmt.Errorf("lyria failed")
		}
		select {
		case <-ctx.Done():
			return GenerateResult{}, ctx.Err()
		case <-time.After(pollInterval):
		}
	}
}

func (c *Client) submit(ctx context.Context, prompt string) (string, error) {
	body, _ := json.Marshal(map[string]any{
		"params": map[string]any{
			"model": c.Model,
			"params": map[string]any{
				"prompt": prompt,
			},
		},
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/workflows/v1/models/submit", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	c.auth(req)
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
		return "", fmt.Errorf("picsart submit http %d", res.StatusCode)
	}
	id, _, _, err := ParseEnvelope(raw)
	if err != nil {
		return "", err
	}
	if id == "" {
		return "", fmt.Errorf("picsart submit missing task id")
	}
	return id, nil
}

func (c *Client) poll(ctx context.Context, taskID string) (status string, result json.RawMessage, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.BaseURL+"/workflows/v1/models/"+taskID+"/result", nil)
	if err != nil {
		return "", nil, err
	}
	c.auth(req)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return "", nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 2<<20))
	if err != nil {
		return "", nil, err
	}
	if res.StatusCode >= 300 {
		return "", nil, fmt.Errorf("picsart poll http %d", res.StatusCode)
	}
	_, status, result, err = ParseEnvelope(raw)
	return status, result, err
}

func (c *Client) download(ctx context.Context, audioURL, mime string) ([]byte, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, audioURL, nil)
	if err != nil {
		return nil, "", err
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		return nil, "", fmt.Errorf("picsart audio http %d", res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, maxAudioBytes+1))
	if err != nil {
		return nil, "", err
	}
	if len(data) > maxAudioBytes {
		return nil, "", fmt.Errorf("picsart audio too large")
	}
	resolved := strings.TrimSpace(res.Header.Get("Content-Type"))
	if resolved == "" {
		resolved = mime
	}
	if resolved == "" {
		resolved = "audio/mpeg"
	}
	return data, resolved, nil
}

func (c *Client) auth(req *http.Request) {
	req.Header.Set("Authorization", "Bearer "+c.APIKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "Melodex-Control-Plane/1.0 (+https://www.melodexstudio.com)")
}

// ParseEnvelope reads the Picsart gateway status envelope from the Lyria 3.5 HTTP docs.
func ParseEnvelope(raw []byte) (id, status string, result json.RawMessage, err error) {
	var env envelope
	if json.Unmarshal(raw, &env) != nil {
		return "", "", nil, fmt.Errorf("picsart invalid json")
	}
	if len(env.Response) == 0 {
		return "", "", nil, fmt.Errorf("picsart missing response")
	}
	var task taskBody
	if json.Unmarshal(env.Response, &task) != nil {
		return "", "", nil, fmt.Errorf("picsart invalid response")
	}
	st := strings.ToUpper(strings.TrimSpace(task.Status))
	if st == "" && strings.EqualFold(strings.TrimSpace(env.Status), "success") {
		st = "ACCEPTED"
	}
	return strings.TrimSpace(task.ID), st, task.Result, nil
}

// AudioURLFromResult extracts the audio URL from response.result as documented:
// prefer result.url, else result.items[0].url. Ignores the SDK generate() top-level shape.
func AudioURLFromResult(result json.RawMessage) (url, mimeType string) {
	if len(result) == 0 {
		return "", ""
	}
	var parsed assetResult
	if json.Unmarshal(result, &parsed) != nil {
		return "", ""
	}
	url = strings.TrimSpace(parsed.URL)
	if url == "" && len(parsed.Items) > 0 {
		url = strings.TrimSpace(parsed.Items[0].URL)
	}
	return url, strings.TrimSpace(parsed.MimeType)
}
