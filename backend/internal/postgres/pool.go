package postgres

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const pingTimeout = 2 * time.Second

// Pool is a pgx connection pool used for readiness checks in Phase 1.
type Pool struct {
	inner *pgxpool.Pool
}

// Open creates a pool from DATABASE_URL.
func Open(ctx context.Context, databaseURL string) (*Pool, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("connect database: %w", err)
	}
	return &Pool{inner: pool}, nil
}

// Ping runs SELECT 1 with a short timeout.
func (p *Pool) Ping(ctx context.Context) error {
	if p == nil || p.inner == nil {
		return fmt.Errorf("database pool is not initialized")
	}
	ctx, cancel := context.WithTimeout(ctx, pingTimeout)
	defer cancel()
	return p.inner.Ping(ctx)
}

// Close releases pool resources.
func (p *Pool) Close() {
	if p == nil || p.inner == nil {
		return
	}
	p.inner.Close()
}
