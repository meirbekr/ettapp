package app

import (
	"fmt"
	"math"
)

// Part is one piece of a carcass. Paired parts exist on both sides
// (сол = left, оң = right) and are sold per side.
type Part struct {
	Key    string  `json:"key"`
	Name   string  `json:"name"`
	NameRU string  `json:"name_ru"`
	Share  float64 `json:"share_pct"` // % of carcass weight, per side for paired parts
	Paired bool    `json:"paired"`
	Jilik  bool    `json:"is_jilik"`
}

// The 12 жілік: 6 bones on each side. Shares are approximate estimates and
// should be checked with farmers.
var jilikParts = []Part{
	{"jaur", "Жауырын", "лопатка", 5.5, true, true},
	{"tokp", "Тоқпан жілік", "плечевая", 4, true, true},
	{"kari", "Кәрі жілік", "предплечье", 2.5, true, true},
	{"jamb", "Жамбас", "тазовая", 6, true, true},
	{"ortan", "Ортан жілік", "бедро", 7.5, true, true},
	{"asyq", "Асықты жілік", "голень", 4, true, true},
}

// Extra parts can only be taken together with at least one жілік.
var extraParts = map[string][]Part{
	"horse": {
		{"jal", "Жал", "гривный жир", 3, false, false},
		{"neck", "Мойын", "шея", 5, false, false},
		{"spine", "Омыртқа", "хребет", 8, false, false},
		{"jaya", "Жая", "крупный жир", 4, false, false},
		{"rib", "Қазы-қабырға", "рёбра с казы", 8, true, false},
		{"brisket", "Төс", "грудинка", 5, false, false},
	},
	"cow": {
		{"neck", "Мойын", "шея", 6, false, false},
		{"spine", "Омыртқа", "хребет", 9, false, false},
		{"tail", "Құйымшақ", "крестец", 3, false, false},
		{"rib", "Қабырға", "рёбра", 9, true, false},
		{"brisket", "Төс", "грудинка", 5, false, false},
	},
	"sheep": {
		{"neck", "Мойын", "шея", 6, false, false},
		{"spine", "Омыртқа", "хребет", 9, false, false},
		{"tail", "Құйрық", "курдюк", 5, false, false},
		{"rib", "Қабырға", "рёбра", 8, true, false},
		{"brisket", "Төс", "грудинка", 5, false, false},
	},
}

type Species struct {
	Key  string   `json:"key"`
	Name string   `json:"name"`
	Sex  []Option `json:"sex"`
}

type Option struct {
	Key  string `json:"key"`
	Name string `json:"name"`
}

var speciesList = []Species{
	{"horse", "Жылқы", []Option{{"c", "Ат (мерин)"}, {"f", "Бие (кобыла)"}, {"m", "Айғыр (жеребец)"}}},
	{"cow", "Сиыр", []Option{{"f", "Сиыр (корова)"}, {"m", "Бұқа (бык)"}, {"c", "Өгіз (вол)"}}},
	{"sheep", "Қой", []Option{{"m", "Қошқар (баран)"}, {"f", "Саулық (овца)"}, {"c", "Ісек (валух)"}}},
}

func findSpecies(key string) (Species, bool) {
	for _, s := range speciesList {
		if s.Key == key {
			return s, true
		}
	}
	return Species{}, false
}

func validSex(species, sex string) bool {
	s, ok := findSpecies(species)
	if !ok {
		return false
	}
	for _, o := range s.Sex {
		if o.Key == sex {
			return true
		}
	}
	return false
}

func Parts(species string) []Part {
	return append(append([]Part{}, jilikParts...), extraParts[species]...)
}

// ---- Равные доли (Үлес / Соғым-бокс) ----
//
// Покупатель берёт не отдельную часть туши, а равную долю. Туша делится на
// ShareCount равных долей, в каждой одинаковый микс (ShareMix), поэтому все
// доли весят и стоят одинаково и никто не забирает только лучшие куски.
// ВСЕ ЦИФРЫ НИЖЕ ПРЕДВАРИТЕЛЬНЫЕ: меняйте здесь, сайт берёт их из /api/catalog.

// ShareCount — на сколько равных долей делится туша.
var ShareCount = map[string]int{"horse": 12, "cow": 18, "sheep": 4}

// MixGroup — одна составляющая доли: сколько % веса доли и из каких частей туши.
type MixGroup struct {
	Key    string   `json:"key"`
	Name   string   `json:"name"`
	NameRU string   `json:"name_ru"`
	Pct    float64  `json:"pct"`
	Parts  []string `json:"parts"` // ключи частей из списков выше; парные берутся по сторонам
}

// ShareMix — состав каждой доли («стандарт честного микса»). Сумма Pct = 100.
var ShareMix = []MixGroup{
	{"meat", "Жұмсақ ет / жіліктер", "сочная мякоть / жіліктер", 60,
		[]string{"ortan", "jamb", "jaur", "tokp", "asyq", "kari", "jaya", "jal", "tail"}},
	{"rib", "Қабырға / төс", "рёбра и грудинка", 25, []string{"rib", "brisket"}},
	{"bone", "Сорпалық сүйек", "суповая кость", 15, []string{"neck", "spine"}},
}

// Slot is what a buyer actually claims: one equal share of the carcass.
// Pieces lists where the share's cuts come from (part keys with side, e.g.
// "ortan_L"), at least one per mix group, so the site can highlight them.
type Slot struct {
	ID     string    `json:"id"` // "s1", "s2", ...
	Part   string    `json:"part"`
	Name   string    `json:"name"`
	NameRU string    `json:"name_ru"`
	Side   string    `json:"side,omitempty"`
	Jilik  bool      `json:"is_jilik"`
	KG     float64   `json:"kg"`
	Price  int       `json:"price"`
	Pieces []string  `json:"pieces"`
	Mix    []MixPart `json:"mix"`
}

// MixPart is one mix group inside a concrete share, in kg.
type MixPart struct {
	Key string  `json:"key"`
	KG  float64 `json:"kg"`
}

// groupPieces expands a mix group into concrete pieces of this species.
func groupPieces(species string, g MixGroup) []string {
	byKey := map[string]Part{}
	for _, p := range Parts(species) {
		byKey[p.Key] = p
	}
	var out []string
	for _, k := range g.Parts {
		p, ok := byKey[k]
		if !ok {
			continue
		}
		if p.Paired {
			out = append(out, k+"_L", k+"_R")
		} else {
			out = append(out, k)
		}
	}
	return out
}

func round1(x float64) float64 { return math.Round(x*10) / 10 }

func Slots(species string, carcassKG float64, pricePerKG int) []Slot {
	n := ShareCount[species]
	if n == 0 {
		return nil
	}
	kg := round1(carcassKG / float64(n))
	price := int(math.Round(kg * float64(pricePerKG)))
	groups := make([][]string, len(ShareMix))
	for i, g := range ShareMix {
		groups[i] = groupPieces(species, g)
	}
	out := make([]Slot, 0, n)
	for i := 0; i < n; i++ {
		s := Slot{ID: fmt.Sprintf("s%d", i+1), Part: "share", Name: fmt.Sprintf("Үлес №%d", i+1), NameRU: fmt.Sprintf("Доля №%d", i+1),
			Jilik: true, KG: kg, Price: price, Pieces: []string{}, Mix: []MixPart{}}
		for gi, g := range ShareMix {
			// Куски группы раздаются по кругу: каждая часть туши попадает
			// хотя бы в одну долю, и в каждой доле есть кусок из каждой группы.
			got := false
			for j := i; j < len(groups[gi]); j += n {
				s.Pieces = append(s.Pieces, groups[gi][j])
				got = true
			}
			if !got && len(groups[gi]) > 0 {
				s.Pieces = append(s.Pieces, groups[gi][i%len(groups[gi])])
			}
			s.Mix = append(s.Mix, MixPart{g.Key, round1(kg * g.Pct / 100)})
		}
		out = append(out, s)
	}
	return out
}

func slotIndex(species string, carcassKG float64, pricePerKG int) map[string]Slot {
	m := map[string]Slot{}
	for _, s := range Slots(species, carcassKG, pricePerKG) {
		m[s.ID] = s
	}
	return m
}
