// Package app is the ettapp HTTP API: farmers post animals, buyers split the
// carcass by жілік, the platform delivers packages to the door.
package app

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Config struct {
	UploadDir   string
	AdminPhones []string // normalized, e.g. +77001234567
	DevMode     bool     // return SMS codes in the API response
	CORSOrigin  string
}

// SMSSender delivers login codes. Plug a real provider in here.
type SMSSender interface {
	Send(ctx context.Context, phone, text string) error
}

type LogSMS struct{}

func (LogSMS) Send(_ context.Context, phone, text string) error {
	slog.Info("sms (not sent, log only)", "phone", phone, "text", text)
	return nil
}

type Server struct {
	db  *pgxpool.Pool
	cfg Config
	sms SMSSender
	now func() time.Time
}

func New(db *pgxpool.Pool, cfg Config, sms SMSSender) *Server {
	if sms == nil {
		sms = LogSMS{}
	}
	return &Server{db: db, cfg: cfg, sms: sms, now: time.Now}
}

// Kazakhstan has used a single UTC+5 zone since March 2024.
var kzTime = time.FixedZone("KZ", 5*3600)

func (s *Server) Handler() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		if err := s.db.Ping(r.Context()); err != nil {
			writeErr(w, 503, "db down")
			return
		}
		writeJSON(w, 200, map[string]string{"status": "ok"})
	})
	m.HandleFunc("GET /api/catalog", s.catalog)

	m.HandleFunc("POST /api/auth/code", s.sendCode)
	m.HandleFunc("POST /api/auth/verify", s.verifyCode)
	m.HandleFunc("GET /api/me", s.auth(s.getMe))
	m.HandleFunc("PATCH /api/me", s.auth(s.updateMe))

	m.HandleFunc("GET /api/lots", s.listLots)
	m.HandleFunc("GET /api/lots/{id}", s.getLot)
	m.HandleFunc("POST /api/lots", s.auth(s.createLot))
	m.HandleFunc("DELETE /api/lots/{id}", s.auth(s.deleteLot))
	m.HandleFunc("POST /api/lots/{id}/status", s.auth(s.setLotStatus))
	m.HandleFunc("GET /api/lots/{id}/packages", s.auth(s.lotPackages))
	m.HandleFunc("GET /api/farmer/lots", s.auth(s.farmerLots))

	m.HandleFunc("POST /api/lots/{id}/claims", s.auth(s.claim))
	m.HandleFunc("GET /api/my/orders", s.auth(s.myOrders))
	m.HandleFunc("DELETE /api/orders/{id}", s.auth(s.cancelOrder))

	m.HandleFunc("GET /api/admin/deliveries", s.auth(s.admin(s.deliveries)))
	m.HandleFunc("PATCH /api/admin/orders/{id}", s.auth(s.admin(s.setDelivery)))

	files := http.StripPrefix("/uploads/", http.FileServer(http.Dir(s.cfg.UploadDir)))
	m.HandleFunc("GET /uploads/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		files.ServeHTTP(w, r)
	})
	return s.cors(logRequests(m))
}

func (s *Server) catalog(w http.ResponseWriter, r *http.Request) {
	type sp struct {
		Species
		Parts  []Part `json:"parts"`
		Shares int    `json:"shares"`
		Even   bool   `json:"even_cut"`
	}
	var out []sp
	for _, x := range speciesList {
		out = append(out, sp{x, Parts(x.Key), ShareCount[x.Key], EvenCut[x.Key]})
	}
	writeJSON(w, 200, map[string]any{"species": out, "share_mix": ShareMix, "statuses": lotStatuses})
}

// ---- helpers ----

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func (s *Server) fail(w http.ResponseWriter, r *http.Request, err error) {
	slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
	writeErr(w, 500, "Внутренняя ошибка, попробуйте ещё раз")
}

func readJSON(r *http.Request, v any) error {
	dec := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
	if err := dec.Decode(v); err != nil {
		return errors.New("Неверный JSON")
	}
	return nil
}

func pathID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	return id, err == nil && id > 0
}

func (s *Server) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.cfg.CORSOrigin != "" {
			w.Header().Set("Access-Control-Allow-Origin", s.cfg.CORSOrigin)
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(204)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	code int
}

func (r *statusRecorder) WriteHeader(c int) { r.code = c; r.ResponseWriter.WriteHeader(c) }

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rec := &statusRecorder{w, 200}
		next.ServeHTTP(rec, r)
		slog.Info("http", "method", r.Method, "path", r.URL.Path, "status", rec.code, "ms", time.Since(start).Milliseconds())
	})
}

// ---- migrations ----

//go:embed migrations/*.sql
var migrations embed.FS

func Migrate(ctx context.Context, db *pgxpool.Pool) error {
	if _, err := db.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`); err != nil {
		return err
	}
	entries, err := migrations.ReadDir("migrations")
	if err != nil {
		return err
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() < entries[j].Name() })
	for _, e := range entries {
		var done bool
		if err := db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version=$1)`, e.Name()).Scan(&done); err != nil {
			return err
		}
		if done {
			continue
		}
		sql, err := migrations.ReadFile("migrations/" + e.Name())
		if err != nil {
			return err
		}
		tx, err := db.Begin(ctx)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, string(sql)); err != nil {
			tx.Rollback(ctx)
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations(version) VALUES ($1)`, e.Name()); err != nil {
			tx.Rollback(ctx)
			return err
		}
		if err := tx.Commit(ctx); err != nil {
			return err
		}
		slog.Info("migration applied", "version", e.Name())
	}
	return nil
}

func EnsureDir(dir string) error { return os.MkdirAll(dir, 0o755) }
