package app

import (
	"net/http"
)

// GET /api/admin/deliveries?status=full|packed|shipping|delivered
// Orders with buyer phones and addresses, grouped by lot (default: full, packed, shipping).
func (s *Server) deliveries(w http.ResponseWriter, r *http.Request) {
	st := r.URL.Query().Get("status")
	var orders []*Order
	var err error
	if st == "" {
		orders, err = s.queryOrders(r.Context(), `l.status IN ('full','packed','shipping')`)
	} else {
		orders, err = s.queryOrders(r.Context(), `l.status = $1`, st)
	}
	if err != nil {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, orders)
}

// PATCH /api/admin/orders/{id} {"delivery_status": "waiting"|"shipping"|"delivered"}
// When every order of a lot in transit is delivered, the lot becomes "delivered".
func (s *Server) setDelivery(w http.ResponseWriter, r *http.Request) {
	id, _ := pathID(r)
	var in struct {
		DeliveryStatus string `json:"delivery_status"`
	}
	if err := readJSON(r, &in); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	switch in.DeliveryStatus {
	case "waiting", "shipping", "delivered":
	default:
		writeErr(w, 400, "delivery_status: waiting, shipping или delivered")
		return
	}
	ctx := r.Context()
	tx, err := s.db.Begin(ctx)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	defer tx.Rollback(ctx)
	var lotID int64
	err = tx.QueryRow(ctx, `UPDATE orders SET delivery_status=$1 WHERE id=$2 RETURNING lot_id`, in.DeliveryStatus, id).Scan(&lotID)
	if err != nil {
		writeErr(w, 404, "Заказ не найден")
		return
	}
	if _, err := tx.Exec(ctx, `UPDATE lots SET status='delivered', delivered_at=now() WHERE id=$1 AND status='shipping'
		AND NOT EXISTS (SELECT 1 FROM orders WHERE lot_id=$1 AND delivery_status <> 'delivered')`, lotID); err != nil {
		s.fail(w, r, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.fail(w, r, err)
		return
	}
	orders, err := s.queryOrders(ctx, `o.id=$1`, id)
	if err != nil || len(orders) == 0 {
		s.fail(w, r, err)
		return
	}
	writeJSON(w, 200, orders[0])
}
