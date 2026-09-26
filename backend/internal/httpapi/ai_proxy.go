package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Supsource/Melodex/backend/internal/config"
)

const (
	aiChatBodyLimit        = 8 << 20
	aiRouterUserAgent      = "Melodex-Control-Plane/1.0 (+https://www.melodexstudio.com)"
	aiRouterErrorPeekLimit = 4 << 10
	aiRouterLogFieldLimit  = 180
)

// Production AIRouter first-byte latency can exceed 45s on real planner/Copilot
// requests. 60s caused proxy-synthesized 502s (ai_proxy_upstream).
var aiRouterResponseHeaderTimeout = 180 * time.Second

type aiChatMeta struct {
	Model  string `json:"model"`
	Stream bool   `json:"stream"`
}

func (s *Server) handleAIChatCompletions(w http.ResponseWriter, r *http.Request) {
	user, ok := UserFromContext(r.Context())
	if !ok {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return
	}
	userID, _ := uuid.Parse(user.ID)
	started := time.Now()
	if strings.TrimSpace(s.cfg.AIRouterAPIKey) == "" {
		writeError(w, r, http.StatusServiceUnavailable, "AI unavailable")
		return
	}
	target, err := parseAIRouterBaseURL(s.cfg.AIRouterURL)
	if err != nil {
		s.log.Error("ai_proxy_config", "request_id", RequestIDFromContext(r.Context()))
		writeError(w, r, http.StatusServiceUnavailable, "AI unavailable")
		return
	}

	limited := http.MaxBytesReader(w, r.Body, aiChatBodyLimit)
	body, err := io.ReadAll(limited)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeError(w, r, http.StatusRequestEntityTooLarge, "Request body too large")
			return
		}
		writeError(w, r, http.StatusBadRequest, "Invalid body")
		return
	}
	r.Body = io.NopCloser(bytes.NewReader(body))
	r.ContentLength = int64(len(body))
	r.GetBody = func() (io.ReadCloser, error) {
		return io.NopCloser(bytes.NewReader(body)), nil
	}

	meta := parseAIChatMeta(body)
	prompt := lastUserExcerpt(body)
	requestID := RequestIDFromContext(r.Context())
	s.log.Info("ai_proxy_forward",
		"request_id", requestID,
		"body_bytes", len(body),
		"model", meta.Model,
		"stream", meta.Stream,
	)

	proxy := &httputil.ReverseProxy{
		FlushInterval: 100 * time.Millisecond,
		Director: func(req *http.Request) {
			req.URL.Scheme = target.Scheme
			req.URL.Host = target.Host
			req.URL.Path = joinURLPath(target.Path, "/chat/completions")
			req.URL.RawPath = ""
			req.URL.RawQuery = ""
			req.RequestURI = ""
			req.Host = target.Host
			req.Header.Del("Cookie")
			req.Header.Del("Set-Cookie")
			req.Header.Del("Authorization")
			req.Header.Set("Authorization", "Bearer "+s.cfg.AIRouterAPIKey)
			req.Header.Set("User-Agent", aiRouterUserAgent)
		},
		ErrorHandler: func(rw http.ResponseWriter, req *http.Request, err error) {
			s.log.Error("ai_proxy_upstream",
				"request_id", RequestIDFromContext(req.Context()),
				"body_bytes", len(body),
				"model", meta.Model,
				"stream", meta.Stream,
				"err_class", classifyProxyErr(err),
				"err", safeErrString(err),
			)
			s.recordAI(r, userID, true, aiMeta("chat", "chat", meta.Model, prompt, safeErrString(err), started))
			writeProxyError(rw, req, http.StatusBadGateway, "upstream unavailable", "proxy")
		},
		ModifyResponse: func(res *http.Response) error {
			res.Header.Del("Set-Cookie")
			if res.StatusCode >= 400 {
				errType, errMsg := peekJSONError(res)
				s.log.Error("ai_proxy_upstream_status",
					"request_id", requestID,
					"body_bytes", len(body),
					"model", meta.Model,
					"stream", meta.Stream,
					"upstream_status", res.StatusCode,
					"content_type", res.Header.Get("Content-Type"),
					"content_length", res.ContentLength,
					"error_type", errType,
					"error_message", errMsg,
				)
				s.recordAI(r, userID, true, aiMeta("chat", "chat", meta.Model, prompt, errMsg, started))
			} else {
				s.recordAI(r, userID, false, aiMeta("chat", "chat", meta.Model, prompt, "", started))
			}
			return nil
		},
		Transport: &http.Transport{
			Proxy:                 nil,
			ResponseHeaderTimeout: aiRouterResponseHeaderTimeout,
			IdleConnTimeout:       90 * time.Second,
			TLSHandshakeTimeout:   10 * time.Second,
		},
	}
	proxy.ServeHTTP(w, r)
}

func lastUserExcerpt(body []byte) string {
	var parsed struct {
		Messages []struct {
			Role    string          `json:"role"`
			Content json.RawMessage `json:"content"`
		} `json:"messages"`
	}
	if json.Unmarshal(body, &parsed) != nil {
		return ""
	}
	for i := len(parsed.Messages) - 1; i >= 0; i-- {
		if parsed.Messages[i].Role != "user" {
			continue
		}
		raw := parsed.Messages[i].Content
		var text string
		if json.Unmarshal(raw, &text) == nil {
			return text
		}
		var parts []struct {
			Text string `json:"text"`
		}
		if json.Unmarshal(raw, &parts) == nil {
			var b strings.Builder
			for _, part := range parts {
				if part.Text == "" {
					continue
				}
				if b.Len() > 0 {
					b.WriteByte(' ')
				}
				b.WriteString(part.Text)
			}
			return b.String()
		}
		return ""
	}
	return ""
}

func parseAIChatMeta(body []byte) aiChatMeta {
	var meta aiChatMeta
	_ = json.Unmarshal(body, &meta)
	meta.Model = clipLogField(meta.Model)
	return meta
}

func writeProxyError(w http.ResponseWriter, r *http.Request, status int, message, errType string) {
	writeJSON(w, r, status, map[string]any{
		"error": map[string]string{
			"message": message,
			"type":    errType,
		},
		"requestId": RequestIDFromContext(r.Context()),
	})
}

func classifyProxyErr(err error) string {
	if err == nil {
		return "unknown"
	}
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return "timeout"
	}
	msg := strings.ToLower(err.Error())
	switch {
	case strings.Contains(msg, "timeout awaiting response headers"):
		return "timeout"
	case strings.Contains(msg, "http2"):
		return "http2"
	case strings.Contains(msg, "eof"):
		return "eof"
	case strings.Contains(msg, "connection refused"), strings.Contains(msg, "dial "):
		return "dial"
	default:
		return "other"
	}
}

func safeErrString(err error) string {
	if err == nil {
		return ""
	}
	s := err.Error()
	lower := strings.ToLower(s)
	if strings.Contains(lower, "bearer ") || strings.Contains(s, "sk-") || strings.Contains(lower, "authorization") {
		return classifyProxyErr(err)
	}
	return clipLogField(s)
}

func peekJSONError(res *http.Response) (errType, errMsg string) {
	if res == nil || res.Body == nil {
		return "", ""
	}
	ctype := res.Header.Get("Content-Type")
	if !strings.Contains(ctype, "json") {
		return "", ""
	}
	if res.ContentLength > aiRouterErrorPeekLimit {
		return "", ""
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, aiRouterErrorPeekLimit))
	_ = res.Body.Close()
	res.Body = io.NopCloser(bytes.NewReader(raw))
	if err != nil {
		return "", ""
	}
	var payload struct {
		Error json.RawMessage `json:"error"`
	}
	if json.Unmarshal(raw, &payload) != nil || len(payload.Error) == 0 {
		return "", ""
	}
	var asString string
	if json.Unmarshal(payload.Error, &asString) == nil {
		return "", clipLogField(redactSecrets(asString))
	}
	var asObj struct {
		Message string `json:"message"`
		Type    string `json:"type"`
		Code    string `json:"code"`
	}
	if json.Unmarshal(payload.Error, &asObj) != nil {
		return "", ""
	}
	typ := asObj.Type
	if typ == "" {
		typ = asObj.Code
	}
	return clipLogField(redactSecrets(typ)), clipLogField(redactSecrets(asObj.Message))
}

func redactSecrets(s string) string {
	if strings.Contains(strings.ToLower(s), "bearer ") || strings.Contains(s, "sk-") {
		return "[redacted]"
	}
	return s
}

func clipLogField(s string) string {
	s = strings.TrimSpace(s)
	if len(s) > aiRouterLogFieldLimit {
		return s[:aiRouterLogFieldLimit]
	}
	return s
}

func parseAIRouterBaseURL(raw string) (*url.URL, error) {
	trimmed := strings.TrimRight(strings.TrimSpace(raw), "/")
	if trimmed == "" {
		trimmed = config.DefaultAIRouterURL
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return nil, err
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return nil, fmt.Errorf("unsupported scheme")
	}
	if parsed.Host == "" {
		return nil, fmt.Errorf("missing host")
	}
	return parsed, nil
}

func joinURLPath(basePath, suffix string) string {
	base := strings.TrimSuffix(basePath, "/")
	next := "/" + strings.TrimPrefix(suffix, "/")
	if base == "" {
		return next
	}
	return base + next
}
