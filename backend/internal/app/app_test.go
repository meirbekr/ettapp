package app

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Integration test against a real Postgres. Set TEST_DATABASE_URL to run, e.g.
// postgres://ettapp:ettapp@localhost:5432/ettapp_test?sslmode=disable
func setup(t *testing.T) *httptest.Server {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	db, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	if _, err := db.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`); err != nil {
		t.Fatal(err)
	}
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(New(db, Config{UploadDir: t.TempDir(), AdminPhones: []string{"+77000000000"}, DevMode: true}, nil).Handler())
	t.Cleanup(srv.Close)
	return srv
}

type client struct {
	t     *testing.T
	base  string
	token string
}

func (c *client) do(method, path string, body any, want int) map[string]any {
	c.t.Helper()
	var rd *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	} else {
		rd = bytes.NewReader(nil)
	}
	req, _ := http.NewRequest(method, c.base+path, rd)
	req.Header.Set("Content-Type", "application/json")
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	return c.send(req, want)
}

func (c *client) send(req *http.Request, want int) map[string]any {
	c.t.Helper()
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	var raw any
	_ = json.NewDecoder(res.Body).Decode(&raw)
	if res.StatusCode != want {
		c.t.Fatalf("%s %s: status %d, want %d: %v", req.Method, req.URL.Path, res.StatusCode, want, raw)
	}
	switch v := raw.(type) {
	case map[string]any:
		return v
	case []any:
		return map[string]any{"list": v}
	}
	return nil
}

func login(t *testing.T, base, phone string) *client {
	c := &client{t: t, base: base}
	code := c.do("POST", "/api/auth/code", map[string]string{"phone": phone}, 200)["dev_code"].(string)
	c.do("POST", "/api/auth/verify", map[string]string{"phone": phone, "code": "0000x"}, 400)
	c.token = c.do("POST", "/api/auth/verify", map[string]string{"phone": phone, "code": code}, 200)["token"].(string)
	return c
}

func (c *client) createLot(fields map[string]string, photo []byte) map[string]any {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for k, v := range fields {
		mw.WriteField(k, v)
	}
	if photo != nil {
		fw, _ := mw.CreateFormFile("photo", "cow.png")
		fw.Write(photo)
	}
	mw.Close()
	req, _ := http.NewRequest("POST", c.base+"/api/lots", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Authorization", "Bearer "+c.token)
	return c.send(req, 201)
}

// 1x1 PNG
var png1 = []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82")

func TestFullFlow(t *testing.T) {
	srv := setup(t)
	farmer := login(t, srv.URL, "8 701 111 22 33")
	alma := login(t, srv.URL, "+7 (702) 222-33-44")
	bolat := login(t, srv.URL, "7033334455")
	admin := login(t, srv.URL, "+77000000000")
	anon := &client{t: t, base: srv.URL}

	if me := admin.do("GET", "/api/me", nil, 200); me["is_admin"] != true {
		t.Fatal("admin flag missing")
	}
	if me := alma.do("PATCH", "/api/me", map[string]any{"role": "buyer"}, 200); me["role"] != "buyer" {
		t.Fatalf("role not saved: %v", me)
	}
	alma.do("PATCH", "/api/me", map[string]any{"role": "boss"}, 400)
	anon.do("POST", "/api/lots/1/claims", map[string]any{}, 401)

	lot := farmer.createLot(map[string]string{
		"species": "sheep", "sex": "m", "age_years": "1.5", "carcass_kg": "22", "price_per_kg": "3600",
		"place": "Аршалынский р-н", "farmer_name": "Ерлан",
	}, png1)
	id := int(lot["id"].(float64))
	if lot["slots_total"].(float64) != 4 || lot["photo_url"] == "" {
		t.Fatalf("bad lot: %v", lot)
	}
	path := fmt.Sprintf("/api/lots/%d", id)

	// Photo is served.
	res, _ := http.Get(srv.URL + lot["photo_url"].(string))
	if res.StatusCode != 200 {
		t.Fatalf("photo: %d", res.StatusCode)
	}

	// Old per-cut slots and empty orders are refused.
	alma.do("POST", path+"/claims", map[string]any{"slots": []string{"neck"}, "name": "Алма", "address": "Астана, Кенесары 1"}, 400)
	alma.do("POST", path+"/claims", map[string]any{"slots": []string{}, "name": "Алма", "address": "Астана, Кенесары 1"}, 400)
	// Алма takes two equal shares; each has the same weight and a mixed set of pieces.
	o := alma.do("POST", path+"/claims", map[string]any{"slots": []string{"s1", "s2"}, "name": "Алма", "address": "Астана, Кенесары 1"}, 201)
	items := o["items"].([]any)
	if len(items) != 2 || items[0].(map[string]any)["kg"] != 5.5 || len(items[0].(map[string]any)["pieces"].([]any)) < 3 {
		t.Fatalf("order: %v", o)
	}
	// Another share for Алма, address remembered from profile.
	alma.do("POST", path+"/claims", map[string]any{"slots": []string{"s3"}}, 201)
	// Conflict for Болат.
	bolat.do("POST", path+"/claims", map[string]any{"slots": []string{"s1", "s4"}, "name": "Болат", "address": "Астана, Абая 5"}, 409)

	got := bolat.do("GET", path, nil, 200)
	mine := 0
	for _, s := range got["slots"].([]any) {
		if s.(map[string]any)["mine"] == true {
			mine++
		}
	}
	if got["slots_taken"].(float64) != 3 || mine != 0 {
		t.Fatalf("taken=%v mine=%d", got["slots_taken"], mine)
	}

	// Farmer can't move to packed before full; buyer can't see packages.
	farmer.do("POST", path+"/status", map[string]string{"status": "packed"}, 409)
	bolat.do("GET", path+"/packages", nil, 403)

	// Болат takes everything else, concurrently with a racing duplicate request.
	var rest []string
	for _, s := range got["slots"].([]any) {
		m := s.(map[string]any)
		if m["taken"] == false {
			rest = append(rest, m["id"].(string))
		}
	}
	var wg sync.WaitGroup
	codes := make([]int, 2)
	for i := range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			b, _ := json.Marshal(map[string]any{"slots": rest, "name": "Болат", "address": "Астана, Абая 5"})
			req, _ := http.NewRequest("POST", srv.URL+path+"/claims", bytes.NewReader(b))
			req.Header.Set("Authorization", "Bearer "+bolat.token)
			r, err := http.DefaultClient.Do(req)
			if err == nil {
				codes[i] = r.StatusCode
				r.Body.Close()
			}
		}()
	}
	wg.Wait()
	if !((codes[0] == 201 && codes[1] == 409) || (codes[0] == 409 && codes[1] == 201)) {
		t.Fatalf("race codes: %v", codes)
	}

	got = anon.do("GET", path, nil, 200)
	if got["status"] != "full" || got["butcher_date"] == "" {
		t.Fatalf("lot should be full: %v %v", got["status"], got["butcher_date"])
	}
	alma.do("DELETE", "/api/orders/1", nil, 409) // too late to cancel

	pk := farmer.do("GET", path+"/packages", nil, 200)["list"].([]any)
	if len(pk) != 2 {
		t.Fatalf("packages: %v", pk)
	}
	if p := pk[0].(map[string]any); p["phone"] != nil || p["address"] != nil {
		t.Fatalf("farmer must not see contacts: %v", p)
	}

	farmer.do("POST", path+"/status", map[string]string{"status": "shipping"}, 403)
	farmer.do("POST", path+"/status", map[string]string{"status": "packed"}, 200)
	admin.do("POST", path+"/status", map[string]string{"status": "shipping"}, 200)

	bolat.do("GET", "/api/admin/deliveries", nil, 403)
	dl := admin.do("GET", "/api/admin/deliveries", nil, 200)["list"].([]any)
	if len(dl) != 2 || dl[0].(map[string]any)["address"] == "" || dl[0].(map[string]any)["delivery_status"] != "shipping" {
		t.Fatalf("deliveries: %v", dl)
	}
	var total float64
	for _, d := range dl {
		total += d.(map[string]any)["total_price"].(float64)
	}
	if total != got["total_price"].(float64) {
		t.Fatalf("sum of orders %v != lot total %v", total, got["total_price"])
	}
	for _, d := range dl {
		oid := int(d.(map[string]any)["id"].(float64))
		admin.do("PATCH", fmt.Sprintf("/api/admin/orders/%d", oid), map[string]string{"delivery_status": "delivered"}, 200)
	}
	if st := anon.do("GET", path, nil, 200)["status"]; st != "delivered" {
		t.Fatalf("lot status %v", st)
	}
	if o := alma.do("GET", "/api/my/orders", nil, 200)["list"].([]any); len(o) != 1 || o[0].(map[string]any)["delivery_status"] != "delivered" {
		t.Fatalf("my orders: %v", o)
	}
}

func TestCancelAndDelete(t *testing.T) {
	srv := setup(t)
	farmer := login(t, srv.URL, "87011112233")
	buyer := login(t, srv.URL, "87022223344")
	lot := farmer.createLot(map[string]string{"species": "horse", "sex": "c", "age_years": "4", "carcass_kg": "180", "price_per_kg": "3800", "place": "Ақмола", "farmer_name": "Ерлан"}, nil)
	if lot["slots_total"].(float64) != 12 {
		t.Fatalf("horse slots: %v", lot["slots_total"])
	}
	path := fmt.Sprintf("/api/lots/%d", int(lot["id"].(float64)))
	o := buyer.do("POST", path+"/claims", map[string]any{"slots": []string{"s1"}, "name": "Алма", "address": "Астана"}, 201)
	farmer.do("DELETE", path, nil, 409)
	buyer.do("DELETE", fmt.Sprintf("/api/orders/%d", int(o["id"].(float64))), nil, 204)
	buyer.do("DELETE", path, nil, 409)
	farmer.do("DELETE", path, nil, 204)
	farmer.do("GET", path, nil, 404)
}

func TestWholeOnly(t *testing.T) {
	srv := setup(t)
	farmer := login(t, srv.URL, "87011112233")
	buyer := login(t, srv.URL, "87022223344")
	lot := farmer.createLot(map[string]string{"species": "horse", "sex": "f", "age_years": "6", "carcass_kg": "250", "price_per_kg": "3900", "place": "Аршалы", "farmer_name": "Ерлан", "whole_only": "true"}, nil)
	if lot["whole_only"] != true {
		t.Fatalf("whole_only not saved: %v", lot)
	}
	path := fmt.Sprintf("/api/lots/%d", int(lot["id"].(float64)))
	buyer.do("POST", path+"/claims", map[string]any{"slots": []string{"s1"}, "name": "Алма", "address": "Астана"}, 400)
	var all []string
	for _, s := range buyer.do("GET", path, nil, 200)["slots"].([]any) {
		all = append(all, s.(map[string]any)["id"].(string))
	}
	buyer.do("POST", path+"/claims", map[string]any{"slots": all, "name": "Алма", "address": "Астана"}, 201)
	if st := buyer.do("GET", path, nil, 200)["status"]; st != "full" {
		t.Fatalf("status %v", st)
	}
}

func TestPhones(t *testing.T) {
	for in, want := range map[string]string{"8 701 111 22 33": "+77011112233", "+7 (702) 222-33-44": "+77022223344", "7033334455": "+77033334455"} {
		if got, ok := NormalizePhone(in); !ok || got != want {
			t.Errorf("%q -> %q", in, got)
		}
	}
	for _, bad := range []string{"123", "+1 555 123 4567", ""} {
		if _, ok := NormalizePhone(bad); ok {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestSharesSumTo100(t *testing.T) {
	for _, sp := range speciesList {
		sum := 0.0
		for _, p := range Parts(sp.Key) {
			if p.Paired {
				sum += 2 * p.Share
			} else {
				sum += p.Share
			}
		}
		if sum != 100 {
			t.Errorf("%s: shares sum to %v", sp.Key, sum)
		}
	}
}

func TestEqualShares(t *testing.T) {
	sum := 0.0
	for _, g := range ShareMix {
		sum += g.Pct
	}
	if sum != 100 {
		t.Fatalf("share mix sums to %v", sum)
	}
	for _, sp := range speciesList {
		slots := Slots(sp.Key, 240, 3000)
		if len(slots) != ShareCount[sp.Key] {
			t.Fatalf("%s: %d shares", sp.Key, len(slots))
		}
		valid := map[string]bool{}
		for _, g := range ShareMix {
			for _, p := range groupPieces(sp.Key, g) {
				valid[p] = true
			}
		}
		covered := map[string]bool{}
		for _, s := range slots {
			for _, p := range s.Pieces {
				covered[p] = true
			}
			if s.KG != slots[0].KG || s.Price != slots[0].Price || len(s.Pieces) < len(ShareMix) {
				t.Fatalf("%s: shares differ: %+v vs %+v", sp.Key, s, slots[0])
			}
			for _, p := range s.Pieces {
				if !valid[p] {
					t.Fatalf("%s: unknown piece %s", sp.Key, p)
				}
			}
		}
		if len(covered) != len(valid) {
			t.Fatalf("%s: %d of %d carcass pieces are in some share", sp.Key, len(covered), len(valid))
		}
	}
}

// Конь: каждая из 12 долей получает 1/12 каждой части туши.
func TestHorseEvenCut(t *testing.T) {
	slots := Slots("horse", 210, 4200)
	total := map[string]float64{}
	for _, s := range slots {
		if s.KG != 17.5 || len(s.Cuts) != len(Parts("horse")) {
			t.Fatalf("bad share: %+v", s)
		}
		sum := 0.0
		for i, c := range s.Cuts {
			if c.KG != slots[0].Cuts[i].KG {
				t.Fatalf("%s: %s differs from share 1", s.ID, c.Key)
			}
			total[c.Key] += c.KG
			sum += c.KG
		}
		if math.Abs(sum-s.KG) > 0.01 {
			t.Fatalf("%s: cuts weigh %v, share %v", s.ID, sum, s.KG)
		}
	}
	for key, want := range map[string]float64{"jal": 2.1, "neck": 14.7, "rib_L": 16.8, "rib_R": 16.8, "ortan_L": 15.75, "kari_R": 5.25} {
		if math.Abs(total[key]-want) > 0.01 {
			t.Errorf("%s: %v kg over all shares, want %v", key, total[key], want)
		}
	}
	if Slots("sheep", 22, 3600)[0].Cuts != nil {
		t.Error("sheep should keep the mixed shares")
	}
}

// Корова: 18 долей, парные части режутся по 9 кусков с каждой стороны.
func TestCowEvenCut(t *testing.T) {
	count, total := map[string]int{}, map[string]float64{}
	for _, s := range Slots("cow", 270, 3400) {
		if s.KG != 15 || len(s.Cuts) != len(Parts("cow")) {
			t.Fatalf("bad share: %+v", s)
		}
		for _, c := range s.Cuts {
			count[c.Key]++
			total[c.Key] += c.KG
		}
	}
	for key, want := range map[string]float64{"neck": 16.2, "tail": 8.1, "rib_L": 24.3, "rib_R": 24.3, "ortan_R": 20.25} {
		n := 18
		if strings.HasSuffix(key, "_L") || strings.HasSuffix(key, "_R") {
			n = 9
		}
		if count[key] != n || math.Abs(total[key]-want) > 0.02 {
			t.Errorf("%s: %d pieces, %v kg, want %d and %v", key, count[key], total[key], n, want)
		}
	}
}
