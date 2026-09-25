package lyria

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	DefaultOpenRouterBaseURL = "https://openrouter.ai/api/v1"
	maxUpstreamBytes         = 40 << 20
)

// OpenRouterLyriaProvider calls Google Lyria 3 Pro through OpenRouter chat completions.
// Request fields follow the chat-completions contract and this model's published schema:
// model, messages, modalities ["text","audio"], and stream. supported_voices is null, so
// no voice is sent. Audio is read from the documented delta.audio / message.audio object.
type OpenRouterLyriaProvider struct {
	BaseURL string
	APIKey  string
	Model   string
	Timeout time.Duration
	HTTP    *http.Client
}

type chatRequest struct {
	Model      string        `json:"model"`
	Messages   []chatMessage `json:"messages"`
	Modalities []string      `json:"modalities"`
	Stream     bool          `json:"stream"`
}

type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type chatCompletion struct {
	Error   *apiError    `json:"error"`
	Choices []chatChoice `json:"choices"`
}

type apiError struct {
	Message string `json:"message"`
	Type    string `json:"type"`
	Code    any    `json:"code"`
}

type chatChoice struct {
	Error   *apiError      `json:"error"`
	Delta   *choiceDelta   `json:"delta"`
	Message *choiceMessage `json:"message"`
}

type choiceDelta struct {
	Audio *chatAudio `json:"audio"`
}

type choiceMessage struct {
	Audio *chatAudio `json:"audio"`
}

// chatAudio is the documented OpenRouter audio object:
// streaming delta.audio.data / transcript, and message.audio data, id, expires_at, transcript.
type chatAudio struct {
	Data       string `json:"data"`
	Transcript string `json:"transcript"`
	ID         string `json:"id"`
	ExpiresAt  int64  `json:"expires_at"`
}

func NewOpenRouterLyriaProvider(baseURL, apiKey, model string, timeout time.Duration) *OpenRouterLyriaProvider {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = DefaultOpenRouterBaseURL
	}
	if strings.TrimSpace(model) == "" {
		model = DefaultModel
	}
	if timeout <= 0 {
		timeout = 240 * time.Second
	}
	return &OpenRouterLyriaProvider{
		BaseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		APIKey:  strings.TrimSpace(apiKey),
		Model:   strings.TrimSpace(model),
		Timeout: timeout,
		HTTP:    &http.Client{Timeout: timeout},
	}
}

const missingAudioAttempts = 3

func (p *OpenRouterLyriaProvider) Generate(ctx context.Context, prompt string) (GenerateResult, error) {
	var last error
	for attempt := 1; attempt <= missingAudioAttempts; attempt++ {
		if ctx.Err() != nil {
			return GenerateResult{}, ctx.Err()
		}
		result, err := p.generate(ctx, prompt)
		if err == nil || FailureReason(err).Kind != ErrKindMissingAudio {
			return result, err
		}
		last = err
	}
	return GenerateResult{}, last
}

func (p *OpenRouterLyriaProvider) generate(ctx context.Context, prompt string) (GenerateResult, error) {
	if p == nil || strings.TrimSpace(p.APIKey) == "" || p.BaseURL == "" {
		return GenerateResult{}, providerError(ErrKindNotConfigured, "lyria is not configured")
	}
	prompt = strings.TrimSpace(prompt)
	if prompt == "" {
		return GenerateResult{}, providerError(ErrKindMalformed, "prompt is required")
	}
	model := p.Model
	if model == "" {
		model = DefaultModel
	}

	payload, err := json.Marshal(chatRequest{
		Model:      model,
		Messages:   []chatMessage{{Role: "user", Content: prompt}},
		Modalities: []string{"text", "audio"},
		Stream:     true,
	})
	if err != nil {
		return GenerateResult{}, providerError(ErrKindMalformed, "request encode failed")
	}

	reqCtx, cancel := context.WithTimeout(ctx, p.Timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, p.BaseURL+"/chat/completions", bytes.NewReader(payload))
	if err != nil {
		return GenerateResult{}, providerError(ErrKindUpstream, "upstream unavailable")
	}
	req.Header.Set("Authorization", "Bearer "+p.APIKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream, application/json")
	req.Header.Set("User-Agent", "Melodex-Control-Plane/1.0 (+https://www.melodexstudio.com)")
	req.Header.Set("HTTP-Referer", "https://www.melodexstudio.com")
	req.Header.Set("X-Title", "Melodex")

	client := p.HTTP
	if client == nil {
		client = http.DefaultClient
	}
	res, err := client.Do(req)
	if err != nil {
		return GenerateResult{}, providerError(ErrKindUpstream, "upstream unavailable")
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxUpstreamBytes+1))
	if err != nil {
		return GenerateResult{}, providerError(ErrKindUpstream, "upstream unavailable")
	}
	if len(raw) > maxUpstreamBytes {
		return GenerateResult{}, providerError(ErrKindDecode, "audio too large")
	}
	if res.StatusCode >= 300 {
		return GenerateResult{}, providerError(ErrKindUpstream, upstreamFailureReason(res.StatusCode, raw))
	}

	parts, err := collectAudioParts(raw, res.Header.Get("Content-Type"))
	if err != nil {
		if FailureReason(err).Kind == ErrKindMissingAudio {
			return GenerateResult{}, providerError(ErrKindMissingAudio, missingAudioDetail(raw))
		}
		return GenerateResult{}, err
	}
	audio, err := p.materializeAudio(reqCtx, client, parts)
	if err != nil {
		return GenerateResult{}, err
	}
	if len(audio) == 0 {
		return GenerateResult{}, providerError(ErrKindMissingAudio, "audio payload was empty")
	}
	if len(audio) > maxAudioBytes {
		return GenerateResult{}, providerError(ErrKindDecode, "audio too large")
	}
	return GenerateResult{Audio: audio, MimeType: mimeForAudio(audio)}, nil
}

func collectAudioParts(raw []byte, contentType string) ([]string, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return nil, providerError(ErrKindMalformed, "empty response")
	}
	if strings.Contains(strings.ToLower(contentType), "text/event-stream") || bytes.HasPrefix(trimmed, []byte("data:")) {
		return collectSSEAudio(trimmed)
	}
	return audioFromCompletion(trimmed)
}

func missingAudioDetail(raw []byte) string {
	text := string(raw)
	lines := 0
	finish := ""
	content := ""
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		lines++
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" || data == "[DONE]" || len(data) > 4000 {
			continue
		}
		var payload map[string]any
		if json.Unmarshal([]byte(data), &payload) != nil {
			continue
		}
		choices, _ := payload["choices"].([]any)
		if len(choices) == 0 {
			continue
		}
		choice, _ := choices[0].(map[string]any)
		if reason, _ := choice["finish_reason"].(string); reason != "" {
			finish = reason
		}
		delta, _ := choice["delta"].(map[string]any)
		if piece, _ := delta["content"].(string); piece != "" && content == "" {
			content = strings.TrimSpace(piece)
		}
	}
	if len(content) > 80 {
		content = content[:80]
	}
	detail := "stream completed without audio data"
	if lines > 0 {
		detail += "; events=" + strconv.Itoa(lines)
	}
	detail += "; bytes=" + strconv.Itoa(len(raw))
	if strings.Contains(text, `"audio"`) {
		detail += "; audio_field=present"
	}
	if finish != "" {
		detail += "; finish=" + finish
	}
	if content != "" {
		detail += "; content=" + content
	}
	if len(detail) > 180 {
		detail = detail[:180]
	}
	return detail
}

func collectSSEAudio(raw []byte) ([]string, error) {
	var parts []string
	scanner := bufio.NewScanner(bytes.NewReader(raw))
	scanner.Buffer(make([]byte, 64*1024), maxUpstreamBytes)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, ":") || !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" || data == "[DONE]" {
			continue
		}
		chunk, err := audioFromCompletion([]byte(data))
		if err != nil {
			return nil, err
		}
		parts = append(parts, chunk...)
	}
	if err := scanner.Err(); err != nil {
		return nil, providerError(ErrKindMalformed, "truncated event stream")
	}
	if len(parts) == 0 {
		return nil, providerError(ErrKindMissingAudio, "stream completed without audio data")
	}
	return parts, nil
}

func audioFromCompletion(raw []byte) ([]string, error) {
	var completion chatCompletion
	if err := json.Unmarshal(raw, &completion); err != nil {
		return nil, providerError(ErrKindMalformed, "response was not a chat completion")
	}
	if reason := errorReason(completion.Error); reason != "" {
		return nil, providerError(ErrKindUpstream, reason)
	}
	var parts []string
	for _, choice := range completion.Choices {
		if reason := errorReason(choice.Error); reason != "" {
			return nil, providerError(ErrKindUpstream, reason)
		}
		if choice.Delta != nil && choice.Delta.Audio != nil {
			if data := strings.TrimSpace(choice.Delta.Audio.Data); data != "" {
				parts = append(parts, data)
			}
		}
		if choice.Message != nil && choice.Message.Audio != nil {
			if data := strings.TrimSpace(choice.Message.Audio.Data); data != "" {
				parts = append(parts, data)
			}
		}
	}
	return parts, nil
}

func (p *OpenRouterLyriaProvider) materializeAudio(ctx context.Context, client *http.Client, parts []string) ([]byte, error) {
	if len(parts) == 0 {
		return nil, providerError(ErrKindMissingAudio, "response did not include audio data")
	}
	if len(parts) == 1 && isRemoteAudioURL(parts[0]) {
		return p.downloadAudio(ctx, client, parts[0])
	}
	var encoded strings.Builder
	for _, part := range parts {
		if isRemoteAudioURL(part) {
			return nil, providerError(ErrKindMalformed, "mixed audio data and audio url")
		}
		if mime, payload, ok := parseDataAudioURL(part); ok {
			_ = mime
			encoded.WriteString(stripWS(payload))
			continue
		}
		encoded.WriteString(stripWS(part))
	}
	decoded, err := decodeBase64(encoded.String())
	if err != nil {
		return nil, providerError(ErrKindDecode, "audio data was not valid base64")
	}
	return decoded, nil
}

func (p *OpenRouterLyriaProvider) downloadAudio(ctx context.Context, client *http.Client, audioURL string) ([]byte, error) {
	parsed, err := url.Parse(audioURL)
	if err != nil || !allowedAudioURL(parsed, p.BaseURL) {
		return nil, providerError(ErrKindMalformed, "audio url was not allowed")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		return nil, providerError(ErrKindUpstream, "audio download failed")
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, providerError(ErrKindUpstream, "audio download failed")
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		return nil, providerError(ErrKindUpstream, statusReason(res.StatusCode))
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, maxAudioBytes+1))
	if err != nil {
		return nil, providerError(ErrKindUpstream, "audio download failed")
	}
	if len(data) > maxAudioBytes {
		return nil, providerError(ErrKindDecode, "audio too large")
	}
	return data, nil
}

func allowedAudioURL(parsed *url.URL, baseURL string) bool {
	if parsed == nil || parsed.Host == "" {
		return false
	}
	switch parsed.Scheme {
	case "https":
		return true
	case "http":
		base, err := url.Parse(baseURL)
		return err == nil && strings.EqualFold(parsed.Host, base.Host)
	default:
		return false
	}
}

func isRemoteAudioURL(value string) bool {
	return strings.HasPrefix(value, "https://") || strings.HasPrefix(value, "http://")
}

func parseDataAudioURL(value string) (mime, payload string, ok bool) {
	if !strings.HasPrefix(value, "data:audio/") {
		return "", "", false
	}
	comma := strings.Index(value, ",")
	if comma < 0 || !strings.Contains(strings.ToLower(value[:comma]), "base64") {
		return "", "", false
	}
	meta := strings.TrimPrefix(value[:comma], "data:")
	mime = strings.TrimSpace(strings.Split(meta, ";")[0])
	payload = value[comma+1:]
	return mime, payload, payload != ""
}

func upstreamFailureReason(status int, raw []byte) string {
	var completion chatCompletion
	if json.Unmarshal(raw, &completion) == nil {
		if reason := errorReason(completion.Error); reason != "" {
			return reason
		}
	}
	return statusReason(status)
}

func errorReason(apiErr *apiError) string {
	if apiErr == nil {
		return ""
	}
	message := sanitizeReason(apiErr.Message)
	if message == "" {
		message = sanitizeReason(apiErr.Type)
	}
	if message == "" {
		return "upstream error"
	}
	return message
}

func sanitizeReason(value string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return ""
	}
	lower := strings.ToLower(value)
	if strings.Contains(lower, "bearer ") || strings.Contains(lower, "sk-") || strings.Contains(lower, "api_key") || strings.Contains(lower, "authorization") {
		return "upstream error"
	}
	if len(value) > 180 {
		value = value[:180]
	}
	return value
}

func mimeForAudio(audio []byte) string {
	if len(audio) >= 12 && string(audio[0:4]) == "RIFF" && string(audio[8:12]) == "WAVE" {
		return "audio/wav"
	}
	if len(audio) >= 4 && string(audio[0:4]) == "fLaC" {
		return "audio/flac"
	}
	if len(audio) >= 4 && string(audio[0:4]) == "OggS" {
		return "audio/ogg"
	}
	if len(audio) >= 3 && string(audio[0:3]) == "ID3" {
		return "audio/mpeg"
	}
	if len(audio) >= 2 && audio[0] == 0xFF && (audio[1]&0xE0) == 0xE0 {
		return "audio/mpeg"
	}
	// Lyria 3 Pro's documented audio output is MP3 when the payload has no container header.
	return "audio/mpeg"
}

func decodeBase64(value string) ([]byte, error) {
	if decoded, err := base64.StdEncoding.DecodeString(value); err == nil {
		return decoded, nil
	}
	return base64.RawStdEncoding.DecodeString(value)
}

func stripWS(value string) string {
	return strings.Map(func(r rune) rune {
		switch r {
		case ' ', '\n', '\r', '\t':
			return -1
		default:
			return r
		}
	}, value)
}
