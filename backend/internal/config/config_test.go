package config_test

import (
	"strings"
	"testing"
	"time"

	"github.com/Supsource/Melodex/backend/internal/config"
	"github.com/Supsource/Melodex/backend/internal/lyria"
)

func TestLoadRequiresSupabaseURL(t *testing.T) {
	t.Setenv("SUPABASE_URL", "")
	t.Setenv("DATABASE_URL", "postgres://localhost/melodex")
	_, err := config.Load()
	if err == nil || !strings.Contains(err.Error(), "SUPABASE_URL") {
		t.Fatalf("expected SUPABASE_URL error, got %v", err)
	}
}

func TestLoadRequiresDatabaseURL(t *testing.T) {
	t.Setenv("SUPABASE_URL", "https://example.supabase.co")
	t.Setenv("DATABASE_URL", "")
	_, err := config.Load()
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") {
		t.Fatalf("expected DATABASE_URL error, got %v", err)
	}
}

func TestLoadDefaultsAndIssuer(t *testing.T) {
	t.Setenv("SUPABASE_URL", "https://example.supabase.co/")
	t.Setenv("DATABASE_URL", "postgres://localhost/melodex")
	t.Setenv("PORT", "")
	t.Setenv("HTTP_ADDR", "")
	t.Setenv("CORS_ORIGINS", "")
	t.Setenv("SUPABASE_JWT_SECRET", "")
	t.Setenv("AIROUTER_BASE_URL", "")
	t.Setenv("AIROUTER_API_KEY", "")
	t.Setenv("OPENROUTER_API_KEY", "")
	t.Setenv("OPENROUTER_BASE_URL", "")
	t.Setenv("OPENROUTER_LYRIA_MODEL", "")
	t.Setenv("OPENROUTER_LYRIA_TIMEOUT_MS", "")
	t.Setenv("MIRELO_API_KEY", "")
	t.Setenv("MIRELO_BASE_URL", "")
	t.Setenv("MIRELO_MAX_TRANSCRIPTION_SECONDS", "")
	t.Setenv("MIRELO_POLL_INTERVAL_MS", "")
	t.Setenv("MIRELO_POLL_TIMEOUT_MS", "")

	cfg, err := config.Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.HTTPAddr != "0.0.0.0:8080" {
		t.Fatalf("HTTPAddr=%q", cfg.HTTPAddr)
	}
	if cfg.Issuer != "https://example.supabase.co/auth/v1" {
		t.Fatalf("Issuer=%q", cfg.Issuer)
	}
	if cfg.JWKSURL != "https://example.supabase.co/auth/v1/.well-known/jwks.json" {
		t.Fatalf("JWKSURL=%q", cfg.JWKSURL)
	}
	if cfg.Audience != "authenticated" {
		t.Fatalf("Audience=%q", cfg.Audience)
	}
	if cfg.AIRouterURL != config.DefaultAIRouterURL {
		t.Fatalf("AIRouterURL=%q", cfg.AIRouterURL)
	}
	if cfg.AIRouterAPIKey != "" {
		t.Fatalf("AIRouterAPIKey should default empty")
	}
	if cfg.OpenRouterAPIKey != "" {
		t.Fatalf("OpenRouterAPIKey should default empty")
	}
	if cfg.OpenRouterBaseURL != lyria.DefaultOpenRouterBaseURL {
		t.Fatalf("OpenRouterBaseURL=%q", cfg.OpenRouterBaseURL)
	}
	if cfg.OpenRouterLyriaModel != lyria.DefaultModel {
		t.Fatalf("OpenRouterLyriaModel=%q", cfg.OpenRouterLyriaModel)
	}
	if cfg.OpenRouterLyriaModel != "google/lyria-3-pro-preview" {
		t.Fatalf("OpenRouterLyriaModel=%q", cfg.OpenRouterLyriaModel)
	}
	if cfg.MireloAPIKey != "" {
		t.Fatalf("MireloAPIKey should default empty")
	}
	if cfg.MireloBaseURL != "https://api.mirelo.ai" {
		t.Fatalf("MireloBaseURL=%q", cfg.MireloBaseURL)
	}
	if cfg.MireloMaxTranscriptionSeconds != 60 {
		t.Fatalf("MireloMaxTranscriptionSeconds=%d", cfg.MireloMaxTranscriptionSeconds)
	}
	if cfg.MireloPollInterval.Milliseconds() != 1500 {
		t.Fatalf("MireloPollInterval=%s", cfg.MireloPollInterval)
	}
	if cfg.MireloPollTimeout != 5*time.Minute {
		t.Fatalf("MireloPollTimeout=%s", cfg.MireloPollTimeout)
	}
	if len(cfg.CORSOrigins) != 1 || cfg.CORSOrigins[0] != "http://localhost:3000" {
		t.Fatalf("CORSOrigins=%v", cfg.CORSOrigins)
	}
}

func TestLoadMireloFromEnv(t *testing.T) {
	t.Setenv("SUPABASE_URL", "https://example.supabase.co")
	t.Setenv("DATABASE_URL", "postgres://localhost/melodex")
	t.Setenv("MIRELO_API_KEY", " sk-mirelo-server ")
	t.Setenv("MIRELO_BASE_URL", "https://api.mirelo.ai/")
	t.Setenv("MIRELO_MAX_TRANSCRIPTION_SECONDS", "45")
	t.Setenv("MIRELO_POLL_INTERVAL_MS", "1800")
	t.Setenv("MIRELO_POLL_TIMEOUT_MS", "120000")

	cfg, err := config.Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.MireloAPIKey != "sk-mirelo-server" {
		t.Fatalf("MireloAPIKey=%q", cfg.MireloAPIKey)
	}
	if cfg.MireloBaseURL != "https://api.mirelo.ai" {
		t.Fatalf("MireloBaseURL=%q", cfg.MireloBaseURL)
	}
	if cfg.MireloMaxTranscriptionSeconds != 45 {
		t.Fatalf("MireloMaxTranscriptionSeconds=%d", cfg.MireloMaxTranscriptionSeconds)
	}
	if cfg.MireloPollInterval.Milliseconds() != 1800 {
		t.Fatalf("MireloPollInterval=%s", cfg.MireloPollInterval)
	}
	if cfg.MireloPollTimeout != 2*time.Minute {
		t.Fatalf("MireloPollTimeout=%s", cfg.MireloPollTimeout)
	}
}

func TestLoadAIRouterFromEnv(t *testing.T) {
	t.Setenv("SUPABASE_URL", "https://example.supabase.co")
	t.Setenv("DATABASE_URL", "postgres://localhost/melodex")
	t.Setenv("AIROUTER_API_KEY", " sk-server-only ")
	t.Setenv("AIROUTER_BASE_URL", "https://api.airouter.in/v1/")

	cfg, err := config.Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.AIRouterAPIKey != "sk-server-only" {
		t.Fatalf("AIRouterAPIKey=%q", cfg.AIRouterAPIKey)
	}
	if cfg.AIRouterURL != "https://api.airouter.in/v1" {
		t.Fatalf("AIRouterURL=%q", cfg.AIRouterURL)
	}
}

func TestLoadCustomPortAndCORS(t *testing.T) {
	t.Setenv("SUPABASE_URL", "https://example.supabase.co")
	t.Setenv("DATABASE_URL", "postgres://localhost/melodex")
	t.Setenv("PORT", "9090")
	t.Setenv("CORS_ORIGINS", "https://melodexstudio.com, http://localhost:3000")

	cfg, err := config.Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.HTTPAddr != "0.0.0.0:9090" {
		t.Fatalf("HTTPAddr=%q", cfg.HTTPAddr)
	}
	if len(cfg.CORSOrigins) != 2 {
		t.Fatalf("CORSOrigins=%v", cfg.CORSOrigins)
	}
}

func TestLoadInvalidPort(t *testing.T) {
	t.Setenv("SUPABASE_URL", "https://example.supabase.co")
	t.Setenv("DATABASE_URL", "postgres://localhost/melodex")
	t.Setenv("PORT", "nope")
	_, err := config.Load()
	if err == nil {
		t.Fatal("expected port error")
	}
}
