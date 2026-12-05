package app

import (
	"context"
	"log/slog"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Demo data for showing the site to investors and farmers. SeedDemo fills an
// empty database (no lots yet) and does nothing otherwise. Turn it on with
// SEED_DEMO=true. Phones are fake (+7 700 000 ...), log in with them in DEV_MODE.

type demoUser struct{ phone, name, address string }

var demoFarmers = []demoUser{
	{"+77000000011", "Ерлан Сапаров", ""},
	{"+77000000012", "Нұрлан Әбенов", ""},
	{"+77000000013", "Айгүл Жүсіпова", ""},
	{"+77000000014", "Бауыржан Оспанов", ""},
}

var demoBuyers = []demoUser{
	{"+77000000101", "Алма", "Астана, Кенесары 40, кв. 12"},
	{"+77000000102", "Дәурен", "Астана, Тұран 55, кв. 7"},
	{"+77000000103", "Сәуле", "Астана, Сығанақ 18, кв. 90"},
	{"+77000000104", "Тимур", "Астана, Мәңгілік Ел 30, кв. 41"},
	{"+77000000105", "Айжан", "Астана, Сарайшық 5, кв. 3"},
}

type demoLot struct {
	farmer       int // index in demoFarmers
	species, sex string
	age, kg      float64
	price        int
	place        string
	full         bool
	whole        bool             // соғым: only as a whole animal
	claims       map[int][]string // buyer index -> slots
}

var demoLots = []demoLot{
	{0, "horse", "c", 3, 210, 4200, "Аршалы ауданы (50 км)", false, false, map[int][]string{
		0: {"ortan_L", "jaya"},
		1: {"jaur_L", "jaur_R", "neck"},
		2: {"rib_L", "jamb_L"},
	}},
	{1, "horse", "f", 4, 180, 4300, "Шортанды ауданы (70 км)", false, false, map[int][]string{
		3: {"asyq_L", "brisket"},
	}},
	{2, "cow", "m", 2, 240, 3400, "Қосшы (20 км)", false, false, map[int][]string{
		4: {"ortan_R", "spine", "rib_R"},
	}},
	{1, "sheep", "m", 1.5, 22, 3600, "Шортанды ауданы (70 км)", false, false, nil},
	{0, "horse", "f", 6, 250, 3900, "Аршалы ауданы (50 км)", false, true, nil},
	{3, "horse", "c", 5, 230, 4100, "Целиноград ауданы (35 км)", true, false, map[int][]string{
		0: {"jamb_L", "jamb_R", "jaya", "jal"},
		1: {"ortan_L", "ortan_R", "rib_L"},
		2: {"jaur_L", "jaur_R", "tokp_L", "tokp_R", "neck"},
		3: {"asyq_L", "asyq_R", "kari_L", "kari_R"},
		4: {"rib_R", "spine", "brisket"},
	}},
}

func SeedDemo(ctx context.Context, db *pgxpool.Pool) error {
	var n int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM lots`).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return nil
	}
	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	addUser := func(u demoUser) (int64, error) {
		var id int64
		err := tx.QueryRow(ctx, `INSERT INTO users(phone, name, address) VALUES ($1,$2,$3)
			ON CONFLICT (phone) DO UPDATE SET name=EXCLUDED.name RETURNING id`, u.phone, u.name, u.address).Scan(&id)
		return id, err
	}
	farmerIDs := make([]int64, len(demoFarmers))
	for i, u := range demoFarmers {
		if farmerIDs[i], err = addUser(u); err != nil {
			return err
		}
	}
	buyerIDs := make([]int64, len(demoBuyers))
	for i, u := range demoBuyers {
		if buyerIDs[i], err = addUser(u); err != nil {
			return err
		}
	}
	for _, l := range demoLots {
		var lotID int64
		err := tx.QueryRow(ctx, `INSERT INTO lots(farmer_id, species, sex, age_years, carcass_kg, price_per_kg, place, whole_only)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
			farmerIDs[l.farmer], l.species, l.sex, l.age, l.kg, l.price, l.place, l.whole).Scan(&lotID)
		if err != nil {
			return err
		}
		index := slotIndex(l.species, l.kg, l.price)
		for b, slots := range l.claims {
			u := demoBuyers[b]
			var orderID int64
			err := tx.QueryRow(ctx, `INSERT INTO orders(lot_id, buyer_id, name, phone, address) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
				lotID, buyerIDs[b], u.name, u.phone, u.address).Scan(&orderID)
			if err != nil {
				return err
			}
			batch := &pgx.Batch{}
			for _, sl := range slots {
				x := index[sl]
				batch.Queue(`INSERT INTO claims(lot_id, slot, order_id, kg, price) VALUES ($1,$2,$3,$4,$5)`, lotID, sl, orderID, x.KG, x.Price)
			}
			if err := tx.SendBatch(ctx, batch).Close(); err != nil {
				return err
			}
		}
		if l.full {
			if _, err := tx.Exec(ctx, `UPDATE lots SET status='full', full_at=now() WHERE id=$1`, lotID); err != nil {
				return err
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	slog.Info("demo data added", "lots", len(demoLots))
	return nil
}
