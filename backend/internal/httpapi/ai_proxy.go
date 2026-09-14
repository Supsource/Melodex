package httpapi

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
	"time"

	"github.com/Supsource/Melodex/backend/internal/config"
)

const (
	aiChatBodyLimit = 8 << 20
	aiRouterUserAgent = "Melodex-Control-Plane/1.0 (+https://www.melodexstudio.com)"
)

func (s *Server) handleAIChatCompletions(w http.ResponseWriter, r *http.Request) {
	if _, ok := UserFromContext(r.Context()); !ok {
		writeError(w, r, http.StatusUnauthorized, "Unauthorized")
		return
	}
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
		ErrorHandler: func(rw http.ResponseWriter, req *http.Request, _ error) {
			s.log.Error("ai_proxy_upstream", "request_id", RequestIDFromContext(req.Context()))
			writeError(rw, req, http.StatusBadGateway, "upstream unavailable")
		},
		ModifyResponse: func(res *http.Response) error {
			res.Header.Del("Set-Cookie")
			return nil
		},
		Transport: &http.Transport{
			Proxy:                 nil,
			ResponseHeaderTimeout: 60 * time.Second,
			IdleConnTimeout:       90 * time.Second,
			TLSHandshakeTimeout:   10 * time.Second,
		},
	}
	proxy.ServeHTTP(w, r)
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
