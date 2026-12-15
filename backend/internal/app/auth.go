package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	codeTTL      = 5 * time.Minute
	codeCooldown = 60 * time.Second
	codeAttempts = 5
	sessionTTL   = 180 * 24 * time.Hour
)

type User struct {
	ID      int64  `json:"id"`
	Phone   string `json:"phone"`
	Name    string `json:"name"`
	Address string `json:"address"`
	Role    string `json:"role"` // "buyer", "farmer" или "" (ещё не выбрал)
	IsAdmin bool   `json:"is_admin"`
}

type ctxKey struct{}

func userFrom(r *http.Request) *User { u, _ := r.Context().Value(ctxKey{}).(*User); return u }

// NormalizePhone accepts 8 7xx..., +7 (7xx) ..., 7xx... and returns +7XXXXXXXXXX.
func NormalizePhone(s string) (string, bool) {
	var d []byte
	for _, c := range []byte(s) {
		if c >= '0' && c <= '9' {
			d = append(d, c)
		}
	}
	if len(d) == 10 {
		d = append([]byte{'7'}, d...)
	}
	if len(d) == 11 && d[0] == '8' {
		d[0] = '7'
	}
	if len(d) != 11 || d[0] != '7' {
		return "", false
	}
	return "+" + string(d), true
}

func hashStr(s string) string { h := sha256.Sum256([]byte(s)); return hex.EncodeToString(h[:]) }

func randomCode() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(10000))
	return fmt.Sprintf("%04d", n.Int64())
}

func randomToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (s *Server) sendCode(w http.ResponseWriter, r *http.Request) {
	var in struct{ Phone string }
	if err := readJSON(r, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	phone, ok := NormalizePhone(in.Phone)
	if !ok {
		writeErr(w, 400, "Неверный номер телефона")
		return
	}
	var sentAt time.Time
	err := s.db.QueryRow(r.Context(), `SELECT sent_at FROM auth_codes WHERE phone=$1`, phone).Scan(&sentAt)
	if err == nil && s.now().Sub(sentAt) < codeCooldown {
		writeErr(w, 429, "Код уже отправлен, подождите минуту")
		return
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		s.fail(w, r, err)
		return
	}
	code := randomCode()
	_, err = s.db.Exec(r.Context(), `
		INSERT INTO auth_codes(phone, code_hash, attempts, sent_at, expires_at) VALUES ($1,$2,0,$3,$4)
		ON CONFLICT (phone) DO UPDATE SET code_hash=EXCLUDED.code_hash, attempts=0, sent_at=EXCLUDED.sent_at, expires_at=EXCLUDED.expires_at`,
		phone, hashStr(phone+code), s.now(), s.now().Add(codeTTL))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if err := s.sms.Send(r.Context(), phone, "Ettapp: код входа "+code); err != nil {
		s.fail(w, r, err)
		return
	}
	out := map[string]any{"sent": true, "phone": phone}
	if s.cfg.DevMode {
		out["dev_code"] = code
	}
	writeJSON(w, 200, out)
}

func (s *Server) verifyCode(w http.ResponseWriter, r *http.Request) {
	var in struct{ Phone, Code string }
	if err := readJSON(r, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	phone, ok := NormalizePhone(in.Phone)
	if !ok {
		writeErr(w, 400, "Неверный номер телефона")
		return
	}
	ctx := r.Context()
	var hash string
	var attempts int
	var exp time.Time
	err := s.db.QueryRow(ctx, `UPDATE auth_codes SET attempts=attempts+1 WHERE phone=$1 RETURNING code_hash, attempts, expires_at`, phone).Scan(&hash, &attempts, &exp)
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 400, "Сначала запросите код")
		return
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if attempts > codeAttempts || s.now().After(exp) {
		writeErr(w, 400, "Код устарел, запросите новый")
		return
	}
	if hashStr(phone+strings.TrimSpace(in.Code)) != hash {
		writeErr(w, 400, "Неверный код")
		return
	}
	if _, err := s.db.Exec(ctx, `DELETE FROM auth_codes WHERE phone=$1`, phone); err != nil {
		s.fail(w, r, err)
		return
	}
	var uid int64
	err = s.db.QueryRow(ctx, `INSERT INTO users(phone) VALUES ($1) ON CONFLICT (phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING id`, phone).Scan(&uid)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	token := randomToken()
	if _, err := s.db.Exec(ctx, `INSERT INTO sessions(token_hash, user_id, expires_at) VALUES ($1,$2,$3)`, hashStr(token), uid, s.now().Add(sessionTTL)); err != nil {
		s.fail(w, r, err)
		return
	}
	u, err := s.loadUser(ctx, uid)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"token": token, "user": u})
}

func (s *Server) loadUser(ctx context.Context, id int64) (*User, error) {
	u := &User{}
	err := s.db.QueryRow(ctx, `SELECT id, phone, name, address, role FROM users WHERE id=$1`, id).Scan(&u.ID, &u.Phone, &u.Name, &u.Address, &u.Role)
	if err != nil {
		return nil, err
	}
	u.IsAdmin = slices.Contains(s.cfg.AdminPhones, u.Phone)
	return u, nil
}

// auth requires "Authorization: Bearer <token>".
func (s *Server) auth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || token == "" {
			writeErr(w, 401, "Нужно войти по номеру телефона")
			return
		}
		var uid int64
		err := s.db.QueryRow(r.Context(), `SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at > $2`, hashStr(token), s.now()).Scan(&uid)
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 401, "Сессия истекла, войдите снова")
			return
		}
		if err != nil {
			s.fail(w, r, err)
			return
		}
		u, err := s.loadUser(r.Context(), uid)
		if err != nil {
			s.fail(w, r, err)
			return
		}
		next(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, u)))
	}
}

func (s *Server) admin(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !userFrom(r).IsAdmin {
			writeErr(w, 403, "Только для администратора")
			return
		}
		next(w, r)
	}
}

func (s *Server) getMe(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, userFrom(r)) }

func (s *Server) updateMe(w http.ResponseWriter, r *http.Request) {
	var in struct{ Name, Address, Role *string }
	if err := readJSON(r, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	u := userFrom(r)
	if in.Name != nil {
		u.Name = clip(*in.Name, 60)
	}
	if in.Address != nil {
		u.Address = clip(*in.Address, 200)
	}
	if in.Role != nil {
		if *in.Role != "buyer" && *in.Role != "farmer" {
			writeErr(w, 400, "Роль должна быть buyer или farmer")
			return
		}
		u.Role = *in.Role
	}
	if _, err := s.db.Exec(r.Context(), `UPDATE users SET name=$1, address=$2, role=$3 WHERE id=$4`, u.Name, u.Address, u.Role, u.ID); err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, u)
}

func clip(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}
