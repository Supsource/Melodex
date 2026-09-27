package lyria

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestGenerateDoesNotRetryCompletedStreamWithoutAudio(t *testing.T) {
	cases := []struct {
		name string
		body string
	}{
		{
			name: "text only",
			body: "data: {\"choices\":[{\"delta\":{\"content\":\"lyrics\"}}]}\n\ndata: [DONE]\n",
		},
		{
			name: "section marker",
			body: "data: {\"choices\":[{\"delta\":{\"content\":\"[[A0]]\"}}]}\n\ndata: [DONE]\n",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var hits int
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				hits++
				w.Header().Set("Content-Type", "text/event-stream")
				_, _ = w.Write([]byte(tc.body))
			}))
			t.Cleanup(upstream.Close)

			provider := NewOpenRouterLyriaProvider(upstream.URL, "sk-test", DefaultModel, 5*time.Second)
			_, err := provider.Generate(context.Background(), "a sad beat")
			if FailureReason(err).Kind != ErrKindMissingAudio {
				t.Fatalf("kind=%s err=%v", FailureReason(err).Kind, err)
			}
			if hits != 1 {
				t.Fatalf("hits=%d", hits)
			}
		})
	}
}

func TestGenerateReadsAudioAfterTextEvents(t *testing.T) {
	audio := []byte("ID3FAKE")
	encoded := base64.StdEncoding.EncodeToString(audio)
	var hits int
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = w.Write([]byte("data: {\"choices\":[{\"delta\":{\"content\":\"[[A0]]\"}}]}\n\n" +
			"data: {\"choices\":[{\"delta\":{\"audio\":{\"data\":\"" + encoded + "\"}}}]}\n\n" +
			"data: [DONE]\n"))
	}))
	t.Cleanup(upstream.Close)

	provider := NewOpenRouterLyriaProvider(upstream.URL, "sk-test", DefaultModel, 5*time.Second)
	result, err := provider.Generate(context.Background(), "a sad beat")
	if err != nil {
		t.Fatal(err)
	}
	if string(result.Audio) != string(audio) {
		t.Fatalf("audio=%q", result.Audio)
	}
	if hits != 1 {
		t.Fatalf("hits=%d", hits)
	}
}

func TestGenerateDoesNotRetryConnectionClose(t *testing.T) {
	var hits int
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		hj, ok := w.(http.Hijacker)
		if !ok {
			t.Fatal("no hijacker")
		}
		conn, _, err := hj.Hijack()
		if err != nil {
			t.Fatal(err)
		}
		_ = conn.Close()
	}))
	t.Cleanup(upstream.Close)

	provider := NewOpenRouterLyriaProvider(upstream.URL, "sk-test", DefaultModel, 5*time.Second)
	_, err := provider.Generate(context.Background(), "a sad beat")
	if err == nil {
		t.Fatal("expected error")
	}
	if FailureReason(err).Kind != ErrKindUpstream {
		t.Fatalf("kind=%s err=%v", FailureReason(err).Kind, err)
	}
	if hits != 1 {
		t.Fatalf("hits=%d", hits)
	}
}

func TestGenerateDoesNotRetryUpstreamFailure(t *testing.T) {
	for _, status := range []int{http.StatusBadRequest, http.StatusBadGateway} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			var hits int
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				hits++
				w.WriteHeader(status)
				_, _ = w.Write([]byte(`{"error":{"message":"provider down"}}`))
			}))
			t.Cleanup(upstream.Close)

			provider := NewOpenRouterLyriaProvider(upstream.URL, "sk-test", DefaultModel, 5*time.Second)
			_, err := provider.Generate(context.Background(), "a sad beat")
			if FailureReason(err).Kind != ErrKindUpstream {
				t.Fatalf("kind=%s err=%v", FailureReason(err).Kind, err)
			}
			if hits != 1 {
				t.Fatalf("hits=%d", hits)
			}
		})
	}
}

func TestGenerateReadsMessageAudio(t *testing.T) {
	audio := []byte("RIFF....WAVE")
	encoded := base64.StdEncoding.EncodeToString(audio)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/chat/completions" {
			t.Fatalf("path=%s", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-1","choices":[{"message":{"role":"assistant","audio":{"data":"` + encoded + `","id":"audio_abc123","expires_at":1677652400,"transcript":"lyrics"}}}]}`))
	}))
	t.Cleanup(upstream.Close)

	provider := NewOpenRouterLyriaProvider(upstream.URL, "sk-test", DefaultModel, 5*time.Second)
	result, err := provider.Generate(context.Background(), "isolated bass")
	if err != nil {
		t.Fatal(err)
	}
	if string(result.Audio) != string(audio) {
		t.Fatalf("audio=%q", result.Audio)
	}
	if result.MimeType != "audio/wav" {
		t.Fatalf("mime=%s", result.MimeType)
	}
}

func TestGenerateDownloadsAudioURL(t *testing.T) {
	audio := []byte("ID3FAKE")
	var hits int
	var upstream *httptest.Server
	upstream = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		if r.URL.Path == "/chat/completions" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"choices":[{"message":{"audio":{"data":"` + upstream.URL + `/audio.mp3"}}}]}`))
			return
		}
		if r.URL.Path == "/audio.mp3" {
			if r.Header.Get("Authorization") != "" {
				t.Fatal("audio download forwarded authorization")
			}
			_, _ = w.Write(audio)
			return
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(upstream.Close)

	provider := NewOpenRouterLyriaProvider(upstream.URL, "sk-test", DefaultModel, 5*time.Second)
	result, err := provider.Generate(context.Background(), "isolated bass")
	if err != nil {
		t.Fatal(err)
	}
	if string(result.Audio) != string(audio) {
		t.Fatalf("audio=%q", result.Audio)
	}
	if result.MimeType != "audio/mpeg" {
		t.Fatalf("mime=%s", result.MimeType)
	}
	if hits < 2 {
		t.Fatalf("hits=%d", hits)
	}
}
