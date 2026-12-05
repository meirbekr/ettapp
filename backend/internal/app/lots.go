package app

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

var lotStatuses = []Option{
	{"open", "Идёт сбор"},
	{"full", "Собрано, разделка утром"},
	{"packed", "Разделано и упаковано"},
	{"shipping", "В пути"},
	{"delivered", "Доставлено"},
}

type Lot struct {
	ID          int64      `json:"id"`
	FarmerID    int64      `json:"farmer_id"`
	FarmerName  string     `json:"farmer_name"`
	Species     string     `json:"species"`
	Sex         string     `json:"sex"`
	AgeYears    float64    `json:"age_years"`
	CarcassKG   float64    `json:"carcass_kg"`
	PricePerKG  int        `json:"price_per_kg"`
	Place       string     `json:"place"`
	PhotoURL    string     `json:"photo_url"`
	Status      string     `json:"status"`
	WholeOnly   bool       `json:"whole_only"` // соғым: продаётся только целиком
	CreatedAt   time.Time  `json:"created_at"`
	FullAt      *time.Time `json:"full_at,omitempty"`
	ButcherDate string     `json:"butcher_date,omitempty"` // YYYY-MM-DD, morning after the carcass fills up
	SlotsTotal  int        `json:"slots_total"`
	SlotsTaken  int        `json:"slots_taken"`
	TotalPrice  int        `json:"total_price"`
	Slots       []LotSlot  `json:"slots,omitempty"`
}

type LotSlot struct {
	Slot
	Taken bool `json:"taken"`
	Mine  bool `json:"mine"`
}

const lotSelect = `SELECT l.id, l.farmer_id, u.name, l.species, l.sex, l.age_years, l.carcass_kg, l.price_per_kg,
	l.place, l.photo, l.status, l.whole_only, l.created_at, l.full_at,
	(SELECT count(*) FROM claims c WHERE c.lot_id = l.id)
	FROM lots l JOIN users u ON u.id = l.farmer_id `

func scanLot(row pgx.Row) (*Lot, error) {
	l := &Lot{}
	var photo string
	err := row.Scan(&l.ID, &l.FarmerID, &l.FarmerName, &l.Species, &l.Sex, &l.AgeYears, &l.CarcassKG, &l.PricePerKG,
		&l.Place, &photo, &l.Status, &l.WholeOnly, &l.CreatedAt, &l.FullAt, &l.SlotsTaken)
	if err != nil {
		return nil, err
	}
	if photo != "" {
		l.PhotoURL = "/uploads/" + photo
	}
	l.ButcherDate = butcherDate(l.FullAt)
	slots := Slots(l.Species, l.CarcassKG, l.PricePerKG)
	l.SlotsTotal = len(slots)
	for _, s := range slots {
		l.TotalPrice += s.Price
	}
	return l, nil
}

func butcherDate(fullAt *time.Time) string {
	if fullAt == nil {
		return ""
	}
	return fullAt.In(kzTime).AddDate(0, 0, 1).Format("2006-01-02")
}

func (s *Server) queryLots(ctx context.Context, where string, args ...any) ([]*Lot, error) {
	rows, err := s.db.Query(ctx, lotSelect+where+` ORDER BY array_position(ARRAY['open','full','packed','shipping','delivered'], l.status), l.created_at DESC LIMIT 200`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*Lot{}
	for rows.Next() {
		l, err := scanLot(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// GET /api/lots?status=open  (default: everything not yet delivered)
func (s *Server) listLots(w http.ResponseWriter, r *http.Request) {
	st := r.URL.Query().Get("status")
	var lots []*Lot
	var err error
	if st == "" {
		lots, err = s.queryLots(r.Context(), `WHERE l.status <> 'delivered'`)
	} else {
		lots, err = s.queryLots(r.Context(), `WHERE l.status = $1`, st)
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, lots)
}

func (s *Server) farmerLots(w http.ResponseWriter, r *http.Request) {
	lots, err := s.queryLots(r.Context(), `WHERE l.farmer_id = $1`, userFrom(r).ID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, lots)
}

// GET /api/lots/{id} — public; with a token, "mine" marks the caller's pieces.
func (s *Server) getLot(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r)
	if !ok {
		writeErr(w, 404, "Не найдено")
		return
	}
	l, err := scanLot(s.db.QueryRow(r.Context(), lotSelect+`WHERE l.id=$1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 404, "Не найдено")
		return
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	var me int64
	if tok, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer "); ok {
		_ = s.db.QueryRow(r.Context(), `SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at > now()`, hashStr(tok)).Scan(&me)
	}
	rows, err := s.db.Query(r.Context(), `SELECT c.slot, o.buyer_id FROM claims c JOIN orders o ON o.id=c.order_id WHERE c.lot_id=$1`, id)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	owner := map[string]int64{}
	for rows.Next() {
		var slot string
		var buyer int64
		if err := rows.Scan(&slot, &buyer); err != nil {
			rows.Close()
			s.fail(w, r, err)
			return
		}
		owner[slot] = buyer
	}
	rows.Close()
	for _, sl := range Slots(l.Species, l.CarcassKG, l.PricePerKG) {
		b, taken := owner[sl.ID]
		l.Slots = append(l.Slots, LotSlot{sl, taken, taken && me != 0 && b == me})
	}
	writeJSON(w, 200, l)
}

// POST /api/lots — multipart/form-data: species, sex, age_years, carcass_kg,
// price_per_kg, place, farmer_name (optional, saved to profile), photo (file),
// whole_only ("true" = соғым, sold only as a whole animal).
func (s *Server) createLot(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r)
	r.Body = http.MaxBytesReader(w, r.Body, 12<<20)
	if err := r.ParseMultipartForm(12 << 20); err != nil {
		writeErr(w, 400, "Фото слишком большое (максимум 10 МБ)")
		return
	}
	f := r.FormValue
	species, sex := f("species"), f("sex")
	if _, ok := findSpecies(species); !ok {
		writeErr(w, 400, "Вид: horse, cow или sheep")
		return
	}
	if !validSex(species, sex) {
		writeErr(w, 400, "Неверный пол животного")
		return
	}
	age, err1 := strconv.ParseFloat(f("age_years"), 64)
	kg, err2 := strconv.ParseFloat(f("carcass_kg"), 64)
	price, err3 := strconv.Atoi(f("price_per_kg"))
	switch {
	case err1 != nil || age <= 0 || age > 30:
		writeErr(w, 400, "Возраст: от 0.5 до 30 лет")
		return
	case err2 != nil || kg < 5 || kg > 800:
		writeErr(w, 400, "Вес туши: от 5 до 800 кг")
		return
	case err3 != nil || price < 100 || price > 100000:
		writeErr(w, 400, "Цена за кг: от 100 до 100 000 ₸")
		return
	}
	place := clip(f("place"), 80)
	if place == "" {
		writeErr(w, 400, "Укажите село или район")
		return
	}
	if name := clip(f("farmer_name"), 60); name != "" {
		u.Name = name
		if _, err := s.db.Exec(r.Context(), `UPDATE users SET name=$1 WHERE id=$2`, name, u.ID); err != nil {
			s.fail(w, r, err)
			return
		}
	}
	if u.Name == "" {
		writeErr(w, 400, "Укажите ваше имя (farmer_name)")
		return
	}
	photo, err := s.savePhoto(r)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	var id int64
	whole := f("whole_only") == "true"
	err = s.db.QueryRow(r.Context(), `INSERT INTO lots(farmer_id, species, sex, age_years, carcass_kg, price_per_kg, place, photo, whole_only)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, u.ID, species, sex, age, kg, price, place, photo, whole).Scan(&id)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	l, err := scanLot(s.db.QueryRow(r.Context(), lotSelect+`WHERE l.id=$1`, id))
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 201, l)
}

// savePhoto stores the optional "photo" upload and returns its file name.
func (s *Server) savePhoto(r *http.Request) (string, error) {
	file, _, err := r.FormFile("photo")
	if errors.Is(err, http.ErrMissingFile) {
		return "", nil
	}
	if err != nil {
		return "", errors.New("Не удалось прочитать фото")
	}
	defer file.Close()
	head := make([]byte, 512)
	n, _ := io.ReadFull(file, head)
	ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}[http.DetectContentType(head[:n])]
	if ext == "" {
		return "", errors.New("Фото должно быть JPEG, PNG или WebP")
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return "", err
	}
	name := randomToken()[:24] + ext
	out, err := os.Create(filepath.Join(s.cfg.UploadDir, name))
	if err != nil {
		return "", fmt.Errorf("Не удалось сохранить фото")
	}
	defer out.Close()
	if _, err := io.Copy(out, file); err != nil {
		return "", fmt.Errorf("Не удалось сохранить фото")
	}
	return name, nil
}

// DELETE /api/lots/{id} — farmer or admin, only while nobody has claimed anything.
func (s *Server) deleteLot(w http.ResponseWriter, r *http.Request) {
	id, _ := pathID(r)
	u := userFrom(r)
	tag, err := s.db.Exec(r.Context(), `DELETE FROM lots l WHERE l.id=$1 AND (l.farmer_id=$2 OR $3)
		AND NOT EXISTS (SELECT 1 FROM claims c WHERE c.lot_id=l.id)`, id, u.ID, u.IsAdmin)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, 409, "Нельзя снять: объявление не ваше или уже есть покупатели")
		return
	}
	w.WriteHeader(204)
}

// statusSteps: which status a lot must be in before moving to the key status,
// and which timestamp column records it.
var statusSteps = map[string]struct{ from, col string }{
	"packed":    {"full", "packed_at"},
	"shipping":  {"packed", "shipping_at"},
	"delivered": {"shipping", "delivered_at"},
}

// POST /api/lots/{id}/status {"status": "packed"|"shipping"|"delivered"}
// full→packed: the farmer (or admin) after butchering and packing.
// packed→shipping, shipping→delivered: admin (delivery team).
func (s *Server) setLotStatus(w http.ResponseWriter, r *http.Request) {
	id, _ := pathID(r)
	u := userFrom(r)
	var in struct{ Status string }
	if err := readJSON(r, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	step, ok := statusSteps[in.Status]
	if !ok {
		writeErr(w, 400, "Статус: packed, shipping или delivered")
		return
	}
	from, col := step.from, step.col
	var farmer int64
	err := s.db.QueryRow(r.Context(), `SELECT farmer_id FROM lots WHERE id=$1`, id).Scan(&farmer)
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 404, "Не найдено")
		return
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if !(u.IsAdmin || (in.Status == "packed" && farmer == u.ID)) {
		writeErr(w, 403, "Нет прав менять этот статус")
		return
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		s.fail(w, r, err)
		return
	}
	defer tx.Rollback(r.Context())
	tag, err := tx.Exec(r.Context(), `UPDATE lots SET status=$1, `+col+`=now() WHERE id=$2 AND status=$3`, in.Status, id, from)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, 409, "Сейчас этот статус поставить нельзя (нужен статус "+from+")")
		return
	}
	if in.Status == "shipping" || in.Status == "delivered" {
		if _, err := tx.Exec(r.Context(), `UPDATE orders SET delivery_status=$1 WHERE lot_id=$2 AND delivery_status <> 'delivered'`, in.Status, id); err != nil {
			s.fail(w, r, err)
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]string{"status": in.Status})
}

// GET /api/lots/{id}/packages — for the farmer: one package per buyer, with
// the buyer's name and the pieces to put in it. No phones or addresses.
func (s *Server) lotPackages(w http.ResponseWriter, r *http.Request) {
	id, _ := pathID(r)
	u := userFrom(r)
	var farmer int64
	err := s.db.QueryRow(r.Context(), `SELECT farmer_id FROM lots WHERE id=$1`, id).Scan(&farmer)
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 404, "Не найдено")
		return
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if farmer != u.ID && !u.IsAdmin {
		writeErr(w, 403, "Только для фермера этой туши")
		return
	}
	orders, err := s.queryOrders(r.Context(), `o.lot_id=$1`, id)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	for _, o := range orders {
		o.Phone, o.Address = "", ""
	}
	writeJSON(w, 200, orders)
}
