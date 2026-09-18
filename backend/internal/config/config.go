package config

import (
	"fmt"
	"net"
	"os"
	"strconv"
	"strings"

	"github.com/Supsource/Melodex/backend/internal/domain"
)

const (
	defaultPort           = 8080
	defaultCORSOrigin     = "http://localhost:3000"
	audienceAuthenticated = "authenticated"
	DefaultAIRouterURL    = "https://api.airouter.in/v1"
)

type Config struct {
	HTTPAddr        string
	SupabaseURL     string
	Issuer          string
	JWKSURL         string
	JWTSecret       string
	DatabaseURL     string
	CORSOrigins     []string
	Audience        string
	AcceptableSkewS int

	DodoAPIKey      string
	DodoWebhookKey  string
	DodoEnvironment string
	DodoSiteURL     string
	DodoProducts    map[string]domain.PlanID

	TansenURL    string
	TansenAPIKey string

	AIRouterURL    string
	AIRouterAPIKey string
}

func Load() (Config, error) {
	supabaseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("SUPABASE_URL")), "/")
	if supabaseURL == "" {
		return Config{}, fmt.Errorf("SUPABASE_URL is required")
	}

	databaseURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if databaseURL == "" {
		return Config{}, fmt.Errorf("DATABASE_URL is required")
	}

	port := defaultPort
	if raw := strings.TrimSpace(os.Getenv("PORT")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 || parsed > 65535 {
			return Config{}, fmt.Errorf("PORT is invalid")
		}
		port = parsed
	}

	httpAddr := strings.TrimSpace(os.Getenv("HTTP_ADDR"))
	if httpAddr == "" {
		httpAddr = net.JoinHostPort("0.0.0.0", strconv.Itoa(port))
	}

	corsOrigins := parseCSV(os.Getenv("CORS_ORIGINS"))
	if len(corsOrigins) == 0 {
		corsOrigins = []string{defaultCORSOrigin}
	}

	products := map[string]domain.PlanID{}
	if v := strings.TrimSpace(os.Getenv("DODO_PRODUCT_HOBBY_MONTHLY")); v != "" {
		products[v] = domain.PlanHobby
	}
	if v := strings.TrimSpace(os.Getenv("DODO_PRODUCT_CREATOR_MONTHLY")); v != "" {
		products[v] = domain.PlanCreator
	}
	if v := strings.TrimSpace(os.Getenv("DODO_PRODUCT_LABEL_MONTHLY")); v != "" {
		products[v] = domain.PlanLabel
	}

	siteURL := strings.TrimRight(strings.TrimSpace(os.Getenv("DODO_RETURN_BASE_URL")), "/")
	if siteURL == "" {
		siteURL = strings.TrimRight(strings.TrimSpace(os.Getenv("NEXT_PUBLIC_SITE_URL")), "/")
	}
	if siteURL == "" {
		siteURL = "http://localhost:3000"
	}

	aiRouterURL := strings.TrimRight(strings.TrimSpace(os.Getenv("AIROUTER_BASE_URL")), "/")
	if aiRouterURL == "" {
		aiRouterURL = DefaultAIRouterURL
	}

	return Config{
		HTTPAddr:        httpAddr,
		SupabaseURL:     supabaseURL,
		Issuer:          supabaseURL + "/auth/v1",
		JWKSURL:         supabaseURL + "/auth/v1/.well-known/jwks.json",
		JWTSecret:       strings.TrimSpace(os.Getenv("SUPABASE_JWT_SECRET")),
		DatabaseURL:     databaseURL,
		CORSOrigins:     corsOrigins,
		Audience:        audienceAuthenticated,
		AcceptableSkewS: 30,
		DodoAPIKey:      strings.TrimSpace(os.Getenv("DODO_PAYMENTS_API_KEY")),
		DodoWebhookKey:  strings.TrimSpace(os.Getenv("DODO_PAYMENTS_WEBHOOK_KEY")),
		DodoEnvironment: strings.TrimSpace(os.Getenv("DODO_PAYMENTS_ENVIRONMENT")),
		DodoSiteURL:     siteURL,
		DodoProducts:    products,
		TansenURL:       strings.TrimRight(strings.TrimSpace(os.Getenv("MELODEX_TANSEN_API_URL")), "/"),
		TansenAPIKey:    strings.TrimSpace(os.Getenv("MELODEX_TANSEN_API_KEY")),
		AIRouterURL:     aiRouterURL,
		AIRouterAPIKey:  strings.TrimSpace(os.Getenv("AIROUTER_API_KEY")),
	}, nil
}

func parseCSV(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part != "" {
			out = append(out, part)
		}
	}
	return out
}

func (c Config) ProductID(plan domain.PlanID) (string, bool) {
	for id, p := range c.DodoProducts {
		if p == plan {
			return id, true
		}
	}
	return "", false
}
