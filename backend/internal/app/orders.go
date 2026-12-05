package app

import (
	"context"
	"errors"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type OrderItem struct {
	Slot  string  `json:"slot"`
	Name  string  `json:"name"`
	Side  string  `json:"side,omitempty"`
	Jilik bool    `json:"is_jilik"`
	KG    float64 `json:"kg"`
	Price int     `json:"price"`
}

type Order struct {
	ID             int64       `json:"id"`
	LotID          int64       `json:"lot_id"`
	LotStatus      string      `json:"lot_status"`
	Species        string      `json:"species"`
	FarmerName     string      `json:"farmer_name"`
	Place          string      `json:"place"`
	ButcherDate    string      `json:"butcher_date,omitempty"`
	BuyerName      string      `json:"buyer_name"`
	Phone          string      `json:"phone,omitempty"`
	Address        string      `json:"address,omitempty"`
	DeliveryStatus string      `json:"delivery_status"`
	Items          []OrderItem `json:"items"`
	TotalKG        float64     `json:"total_kg"`
	TotalPrice     int         `json:"total_price"`
}

// POST /api/lots/{id}/claims {"slots": ["jamb_L","neck"], "name": "...", "address": "..."}
// Claims pieces of a carcass for the signed-in buyer. A buyer must hold at
// least one жілік in the lot; extras only come with a жілік. When the last
// piece is claimed the lot becomes "full" and is butchered next morning.
func (s *Server) claim(w http.ResponseWriter, r *http.Request) {
	id, _ := pathID(r)
	u := userFrom(r)
	var in struct {
		Slots         []string
		Name, Address string
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	name, addr := clip(in.Name, 60), clip(in.Address, 200)
	if name == "" {
		name = u.Name
	}
	if addr == "" {
		addr = u.Address
	}
	if name == "" || addr == "" {
		writeErr(w, 400, "Укажите имя и адрес доставки")
		return
	}
	if len(in.Slots) == 0 {
		writeErr(w, 400, "Выберите хотя бы один жілік")
		return
	}

	ctx := r.Context()
	tx, err := s.db.Begin(ctx)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	defer tx.Rollback(ctx)

	// Lock the lot so concurrent buyers are served one at a time.
	var status, species string
	var kg float64
	var price int
	var whole bool
	err = tx.QueryRow(ctx, `SELECT status, species, carcass_kg, price_per_kg, whole_only FROM lots WHERE id=$1 FOR UPDATE`, id).Scan(&status, &species, &kg, &price, &whole)
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 404, "Не найдено")
		return
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if status != "open" {
		writeErr(w, 409, "Эта туша уже разобрана")
		return
	}
	index := slotIndex(species, kg, price)

	taken := map[string]int64{} // slot -> buyer
	rows, err := tx.Query(ctx, `SELECT c.slot, o.buyer_id FROM claims c JOIN orders o ON o.id=c.order_id WHERE c.lot_id=$1`, id)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	for rows.Next() {
		var sl string
		var b int64
		if err := rows.Scan(&sl, &b); err != nil {
			rows.Close()
			s.fail(w, r, err)
			return
		}
		taken[sl] = b
	}
	rows.Close()

	hasJilik := false
	for sl, b := range taken {
		if b == u.ID && index[sl].Jilik {
			hasJilik = true
		}
	}
	seen := map[string]bool{}
	var busy []string
	for _, sl := range in.Slots {
		x, ok := index[sl]
		if !ok || seen[sl] {
			writeErr(w, 400, "Неизвестная часть: "+sl)
			return
		}
		seen[sl] = true
		if _, t := taken[sl]; t {
			busy = append(busy, sideName(x))
		}
		hasJilik = hasJilik || x.Jilik
	}
	if len(busy) > 0 {
		writeErr(w, 409, "Уже заняли: "+strings.Join(busy, ", ")+". Выберите другие части")
		return
	}
	if whole && len(in.Slots) != len(index) {
		writeErr(w, 400, "Это соғым: животное продаётся только целиком")
		return
	}
	if !hasJilik {
		writeErr(w, 400, "Нужно взять хотя бы один жілік, дополнительные части только вместе с ним")
		return
	}

	var orderID int64
	err = tx.QueryRow(ctx, `INSERT INTO orders(lot_id, buyer_id, name, phone, address) VALUES ($1,$2,$3,$4,$5)
		ON CONFLICT (lot_id, buyer_id) DO UPDATE SET name=EXCLUDED.name, address=EXCLUDED.address RETURNING id`,
		id, u.ID, name, u.Phone, addr).Scan(&orderID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	for _, sl := range in.Slots {
		x := index[sl]
		if _, err := tx.Exec(ctx, `INSERT INTO claims(lot_id, slot, order_id, kg, price) VALUES ($1,$2,$3,$4,$5)`, id, sl, orderID, x.KG, x.Price); err != nil {
			s.fail(w, r, err)
			return
		}
	}
	if len(taken)+len(in.Slots) == len(index) {
		if _, err := tx.Exec(ctx, `UPDATE lots SET status='full', full_at=now() WHERE id=$1`, id); err != nil {
			s.fail(w, r, err)
			return
		}
	}
	// Remember name and address for the next order.
	if _, err := tx.Exec(ctx, `UPDATE users SET name=$1, address=$2 WHERE id=$3`, name, addr, u.ID); err != nil {
		s.fail(w, r, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.fail(w, r, err)
		return
	}
	orders, err := s.queryOrders(ctx, `o.id=$1`, orderID)
	if err != nil || len(orders) == 0 {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 201, orders[0])
}

func sideName(x Slot) string {
	switch x.Side {
	case "L":
		return x.Name + " (сол)"
	case "R":
		return x.Name + " (оң)"
	}
	return x.Name
}

func (s *Server) myOrders(w http.ResponseWriter, r *http.Request) {
	orders, err := s.queryOrders(r.Context(), `o.buyer_id=$1`, userFrom(r).ID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, orders)
}

// DELETE /api/orders/{id} — the buyer drops out while the carcass is still being collected.
func (s *Server) cancelOrder(w http.ResponseWriter, r *http.Request) {
	id, _ := pathID(r)
	tag, err := s.db.Exec(r.Context(), `DELETE FROM orders o USING lots l
		WHERE o.id=$1 AND o.buyer_id=$2 AND l.id=o.lot_id AND l.status='open'`, id, userFrom(r).ID)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, 409, "Отменить нельзя: туша уже собрана или заказ не найден")
		return
	}
	w.WriteHeader(204)
}

// queryOrders loads orders with their pieces. where filters on o (orders) / l (lots).
func (s *Server) queryOrders(ctx context.Context, where string, args ...any) ([]*Order, error) {
	rows, err := s.db.Query(ctx, `SELECT o.id, o.lot_id, l.status, l.species, l.carcass_kg, l.price_per_kg, fu.name, l.place, l.full_at,
		o.name, o.phone, o.address, o.delivery_status
		FROM orders o JOIN lots l ON l.id=o.lot_id JOIN users fu ON fu.id=l.farmer_id
		WHERE `+where+` ORDER BY o.lot_id DESC, o.id`, args...)
	if err != nil {
		return nil, err
	}
	out := []*Order{}
	byID := map[int64]*Order{}
	indexes := map[int64]map[string]Slot{}
	var ids []int64
	for rows.Next() {
		o := &Order{Items: []OrderItem{}}
		var kg float64
		var price int
		var fullAt *time.Time
		if err := rows.Scan(&o.ID, &o.LotID, &o.LotStatus, &o.Species, &kg, &price, &o.FarmerName, &o.Place, &fullAt,
			&o.BuyerName, &o.Phone, &o.Address, &o.DeliveryStatus); err != nil {
			rows.Close()
			return nil, err
		}
		o.ButcherDate = butcherDate(fullAt)
		indexes[o.ID] = slotIndex(o.Species, kg, price)
		out = append(out, o)
		byID[o.ID] = o
		ids = append(ids, o.ID)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err = s.db.Query(ctx, `SELECT order_id, slot, kg, price FROM claims WHERE order_id = ANY($1) ORDER BY order_id, slot`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var oid int64
		var it OrderItem
		if err := rows.Scan(&oid, &it.Slot, &it.KG, &it.Price); err != nil {
			return nil, err
		}
		o := byID[oid]
		x := indexes[oid][it.Slot]
		it.Name, it.Side, it.Jilik = x.Name, x.Side, x.Jilik
		o.Items = append(o.Items, it)
		o.TotalKG = math.Round((o.TotalKG+it.KG)*10) / 10
		o.TotalPrice += it.Price
	}
	return out, rows.Err()
}
