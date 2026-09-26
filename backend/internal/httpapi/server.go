package httpapi

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"github.com/Supsource/Melodex/backend/internal/authn"
	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/config"
	"github.com/Supsource/Melodex/backend/internal/dodo"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/projects"
	"github.com/Supsource/Melodex/backend/internal/store"
	"github.com/Supsource/Melodex/backend/internal/usage"
)

const headerRequestID = "X-Request-ID"

type ctxKey int

const (
	ctxUser ctxKey = iota
	ctxRequestID
)

type TokenVerifier interface {
	Verify(ctx context.Context, token string) (authn.User, error)
}

type Pinger interface {
	Ping(ctx context.Context) error
}

type Services struct {
	Billing     *billing.Service
	Usage       *usage.Service
	Generations *generations.Service
	Projects    *projects.Service
	Analytics   store.Store
	Dodo        *dodo.Client
	WebhookKey  string
}

type Server struct {
	cfg      config.Config
	verifier TokenVerifier
	ping     Pinger
	log      *slog.Logger
	svc      Services
	testMux  bool
}

func NewHandler(cfg config.Config, verifier TokenVerifier, ping Pinger, log *slog.Logger) http.Handler {
	return NewHandlerWithServices(cfg, verifier, ping, log, Services{})
}

func NewHandlerWithServices(cfg config.Config, verifier TokenVerifier, ping Pinger, log *slog.Logger, svc Services) http.Handler {
	return newServer(cfg, verifier, ping, log, svc, false).routes()
}

func newServer(cfg config.Config, verifier TokenVerifier, ping Pinger, log *slog.Logger, svc Services, testMux bool) *Server {
	if log == nil {
		log = slog.Default()
	}
	return &Server{cfg: cfg, verifier: verifier, ping: ping, log: log, svc: svc, testMux: testMux}
}

func (s *Server) routes() http.Handler {
	r := chi.NewRouter()
	r.Use(s.recoverer)
	r.Use(s.requestID)
	r.Use(s.logRequest)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   s.cfg.CORSOrigins,
		AllowedMethods:   []string{http.MethodGet, http.MethodHead, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete, http.MethodOptions},
		AllowedHeaders:   []string{"Authorization", "Content-Type", headerRequestID, "Idempotency-Key"},
		AllowCredentials: false,
		MaxAge:           300,
	}))
	r.Use(chimw.NoCache)

	r.Get("/health", s.handleHealth)
	r.Get("/ready", s.handleReady)
	r.Post("/v1/webhooks/dodo", s.handleDodoWebhook)

	r.Route("/v1", func(r chi.Router) {
		r.Use(s.requireJWT)
		r.Get("/me", s.handleMe)
		r.Get("/me/entitlements", s.handleEntitlements)
		r.Get("/me/credits", s.handleCredits)
		r.Get("/me/usage", s.handleUsage)
		r.Post("/billing/checkout", s.handleCheckout)
		r.Post("/billing/portal", s.handlePortal)
		r.Post("/generations", s.handleCreateGeneration)
		r.Get("/generations/{id}", s.handleGetGeneration)
		r.Post("/generations/{id}/complete", s.handleCompleteGeneration)
		r.Post("/generations/{id}/fail", s.handleFailGeneration)
		r.Post("/ai/chat/completions", s.handleAIChatCompletions)
		r.Post("/ai/instruments/generate", s.handleInstrumentGenerate)
		r.Post("/ai/instruments/transcribe", s.handleInstrumentTranscribe)
		r.Get("/projects", s.handleListProjects)
		r.Post("/projects", s.handleCreateProject)
		r.Get("/projects/{id}", s.handleGetProject)
		r.Patch("/projects/{id}", s.handleUpdateProject)
		r.Delete("/projects/{id}", s.handleDeleteProject)
		r.Put("/projects/local/{localId}", s.handleUpsertLocalProject)
		r.Post("/events", s.handleProductEvent)
		r.Post("/presence", s.handlePresence)
	})

	if s.testMux {
		r.Get("/__test/panic", func(http.ResponseWriter, *http.Request) {
			panic("test panic")
		})
	}

	return r
}
