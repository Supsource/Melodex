package main

import (
	"context"
	"log"
	"os"

	"github.com/joho/godotenv"

	"github.com/Supsource/Melodex/backend/internal/postgres"
)

func main() {
	_ = godotenv.Load()
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		log.Fatal("DATABASE_URL is required")
	}
	ctx := context.Background()
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()
	if err := pool.ApplyMigrations(ctx); err != nil {
		log.Fatal(err)
	}
	log.Print("migrations applied")
}
