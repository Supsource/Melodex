package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/joho/godotenv"

	"github.com/Supsource/Melodex/backend/internal/authn"
	"github.com/Supsource/Melodex/backend/internal/billing"
	"github.com/Supsource/Melodex/backend/internal/config"
	"github.com/Supsource/Melodex/backend/internal/credits"
	"github.com/Supsource/Melodex/backend/internal/dodo"
	"github.com/Supsource/Melodex/backend/internal/generations"
	"github.com/Supsource/Melodex/backend/internal/httpapi"
	"github.com/Supsource/Melodex/backend/internal/postgres"
	"github.com/Supsource/Melodex/backend/internal/projects"
	"github.com/Supsource/Melodex/backend/internal/tansen"
)

func main() {
	_ = godotenv.Load()

	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(log)

	cfg, err := config.Load()
	if err != nil {
		log.Error("config", "err", err)
		os.Exit(1)
	}

	ctx := context.Background()
	pool, err := postgres.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Error("database", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	if os.Getenv("MELODEX_AUTO_MIGRATE") == "1" {
		if err := pool.ApplyMigrations(ctx); err != nil {
			log.Error("migrate", "err", err)
			os.Exit(1)
		}
	}

	verifier, err := authn.NewVerifier(authn.Options{
		Issuer:    cfg.Issuer,
		JWKSURL:   cfg.JWKSURL,
		JWTSecret: cfg.JWTSecret,
	})
	if err != nil {
		log.Error("jwt verifier", "err", err)
		os.Exit(1)
	}

	db := postgres.NewStore(pool.DB())
	creditSvc := credits.New(db)
	billingSvc := billing.New(db, creditSvc, cfg.DodoProducts)
	var remote generations.Provider
	if cfg.TansenURL != "" && cfg.TansenAPIKey != "" {
		remote = tansen.New(cfg.TansenURL, cfg.TansenAPIKey)
	}
	genSvc := generations.New(db, creditSvc, billingSvc, remote)
	projSvc := projects.New(db)
	var dodoClient *dodo.Client
	if cfg.DodoAPIKey != "" {
		dodoClient = dodo.New(cfg.DodoAPIKey, cfg.DodoEnvironment, cfg.DodoSiteURL)
	}

	handler := httpapi.NewHandlerWithServices(cfg, verifier, pool, log, httpapi.Services{
		Billing:     billingSvc,
		Credits:     creditSvc,
		Generations: genSvc,
		Projects:    projSvc,
		Dodo:        dodoClient,
		WebhookKey:  cfg.DodoWebhookKey,
	})
	server := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		log.Info("listening", "addr", cfg.HTTPAddr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("listen", "err", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Error("shutdown", "err", err)
		os.Exit(1)
	}
}
