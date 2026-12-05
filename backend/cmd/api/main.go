package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/meirbekr/ettapp/backend/internal/app"
)

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	db, err := pgxpool.New(ctx, env("DATABASE_URL", "postgres://ettapp:ettapp@localhost:5432/ettapp?sslmode=disable"))
	if err != nil {
		slog.Error("db config", "err", err)
		os.Exit(1)
	}
	defer db.Close()
	for i := 0; ; i++ { // wait for Postgres on cold start
		if err = db.Ping(ctx); err == nil || i == 30 {
			break
		}
		time.Sleep(time.Second)
	}
	if err != nil {
		slog.Error("db unreachable", "err", err)
		os.Exit(1)
	}
	if err := app.Migrate(ctx, db); err != nil {
		slog.Error("migrate", "err", err)
		os.Exit(1)
	}

	if env("SEED_DEMO", "") == "true" {
		if err := app.SeedDemo(ctx, db); err != nil {
			slog.Error("seed demo", "err", err)
			os.Exit(1)
		}
	}

	cfg := app.Config{
		UploadDir:  env("UPLOAD_DIR", "./uploads"),
		DevMode:    env("DEV_MODE", "") == "true",
		CORSOrigin: env("CORS_ORIGIN", "*"),
	}
	for _, p := range strings.Split(os.Getenv("ADMIN_PHONES"), ",") {
		if n, ok := app.NormalizePhone(p); ok {
			cfg.AdminPhones = append(cfg.AdminPhones, n)
		}
	}
	if err := app.EnsureDir(cfg.UploadDir); err != nil {
		slog.Error("upload dir", "err", err)
		os.Exit(1)
	}

	srv := &http.Server{
		Addr:              ":" + env("PORT", "8080"),
		Handler:           app.New(db, cfg, nil).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(sctx)
	}()
	slog.Info("listening", "addr", srv.Addr, "dev_mode", cfg.DevMode, "admins", len(cfg.AdminPhones))
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("server", "err", err)
		os.Exit(1)
	}
}
