package lyria

import (
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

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
