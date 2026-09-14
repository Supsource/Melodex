package config_test

import (
	"strings"
	"testing"

	"github.com/Supsource/Melodex/backend/internal/config"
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
	if len(cfg.CORSOrigins) != 1 || cfg.CORSOrigins[0] != "http://localhost:3000" {
		t.Fatalf("CORSOrigins=%v", cfg.CORSOrigins)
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
