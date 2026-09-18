package config

import (
	"fmt"
	"net"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/Supsource/Melodex/backend/internal/domain"
)

const (
	defaultPort           = 8080
	defaultCORSOrigin     = "http://localhost:3000"
	audienceAuthenticated = "authenticated"
	DefaultAIRouterURL    = "https://api.airouter.in/v1"
	DefaultPicsartBaseURL = "https://api.picsart.com"
	DefaultLyriaModel     = "lyria-3.5"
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

	PicsartBaseURL      string
	PicsartAPIKey       string
	PicsartLyriaModel   string
	PicsartLyriaTimeout time.Duration

	MireloBaseURL                 string
	MireloAPIKey                  string
	MireloMaxTranscriptionSeconds int
	MireloPollInterval            time.Duration
	MireloPollTimeout             time.Duration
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

	picsartURL := strings.TrimRight(strings.TrimSpace(os.Getenv("PICSART_BASE_URL")), "/")
	if picsartURL == "" {
		picsartURL = DefaultPicsartBaseURL
	}
	lyriaModel := strings.TrimSpace(os.Getenv("PICSART_LYRIA_MODEL"))
	if lyriaModel == "" {
		lyriaModel = strings.TrimSpace(os.Getenv("LYRIA_MODEL_ID"))
	}
	if lyriaModel == "" {
		lyriaModel = DefaultLyriaModel
	}
	lyriaTimeout := 240 * time.Second
	mireloURL := strings.TrimRight(strings.TrimSpace(os.Getenv("MIRELO_BASE_URL")), "/")
	if mireloURL == "" {
		mireloURL = "https://api.mirelo.ai"
	}
	maxTranscriptionSeconds := 60
	if raw := strings.TrimSpace(os.Getenv("MIRELO_MAX_TRANSCRIPTION_SECONDS")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			maxTranscriptionSeconds = parsed
		}
	}
	pollInterval := 1500 * time.Millisecond
	if raw := strings.TrimSpace(os.Getenv("MIRELO_POLL_INTERVAL_MS")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			pollInterval = time.Duration(parsed) * time.Millisecond
		}
	}
	if pollInterval < time.Second {
		pollInterval = time.Second
	}
	if pollInterval > 2*time.Second {
		pollInterval = 2 * time.Second
	}
	pollTimeout := 5 * time.Minute
	if raw := strings.TrimSpace(os.Getenv("MIRELO_POLL_TIMEOUT_MS")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			pollTimeout = time.Duration(parsed) * time.Millisecond
		}
	}
	if raw := strings.TrimSpace(os.Getenv("PICSART_LYRIA_TIMEOUT_MS")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			lyriaTimeout = time.Duration(parsed) * time.Millisecond
		}
	} else if raw := strings.TrimSpace(os.Getenv("LYRIA_TIMEOUT_MS")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			lyriaTimeout = time.Duration(parsed) * time.Millisecond
		}
	}

	return Config{
		HTTPAddr:                      httpAddr,
		SupabaseURL:                   supabaseURL,
		Issuer:                        supabaseURL + "/auth/v1",
		JWKSURL:                       supabaseURL + "/auth/v1/.well-known/jwks.json",
		JWTSecret:                     strings.TrimSpace(os.Getenv("SUPABASE_JWT_SECRET")),
		DatabaseURL:                   databaseURL,
		CORSOrigins:                   corsOrigins,
		Audience:                      audienceAuthenticated,
		AcceptableSkewS:               30,
		DodoAPIKey:                    strings.TrimSpace(os.Getenv("DODO_PAYMENTS_API_KEY")),
		DodoWebhookKey:                strings.TrimSpace(os.Getenv("DODO_PAYMENTS_WEBHOOK_KEY")),
		DodoEnvironment:               strings.TrimSpace(os.Getenv("DODO_PAYMENTS_ENVIRONMENT")),
		DodoSiteURL:                   siteURL,
		DodoProducts:                  products,
		TansenURL:                     strings.TrimRight(strings.TrimSpace(os.Getenv("MELODEX_TANSEN_API_URL")), "/"),
		TansenAPIKey:                  strings.TrimSpace(os.Getenv("MELODEX_TANSEN_API_KEY")),
		AIRouterURL:                   aiRouterURL,
		AIRouterAPIKey:                strings.TrimSpace(os.Getenv("AIROUTER_API_KEY")),
		PicsartBaseURL:                picsartURL,
		PicsartAPIKey:                 strings.TrimSpace(os.Getenv("PICSART_API_KEY")),
		PicsartLyriaModel:             lyriaModel,
		PicsartLyriaTimeout:           lyriaTimeout,
		MireloBaseURL:                 mireloURL,
		MireloAPIKey:                  strings.TrimSpace(os.Getenv("MIRELO_API_KEY")),
		MireloMaxTranscriptionSeconds: maxTranscriptionSeconds,
		MireloPollInterval:            pollInterval,
		MireloPollTimeout:             pollTimeout,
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
