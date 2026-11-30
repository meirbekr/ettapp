package app

import "math"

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

// Slot is what a buyer actually claims: a part, on one side if paired.
type Slot struct {
	ID     string  `json:"id"`
	Part   string  `json:"part"`
	Name   string  `json:"name"`
	NameRU string  `json:"name_ru"`
	Side   string  `json:"side,omitempty"` // "L" (сол) / "R" (оң) / "" for unpaired
	Jilik  bool    `json:"is_jilik"`
	KG     float64 `json:"kg"`
	Price  int     `json:"price"`
}

func Slots(species string, carcassKG float64, pricePerKG int) []Slot {
	var out []Slot
	for _, p := range Parts(species) {
		kg := math.Round(p.Share/100*carcassKG*10) / 10
		price := int(math.Round(kg * float64(pricePerKG)))
		sides := []string{""}
		if p.Paired {
			sides = []string{"L", "R"}
		}
		for _, side := range sides {
			id := p.Key
			if side != "" {
				id += "_" + side
			}
			out = append(out, Slot{id, p.Key, p.Name, p.NameRU, side, p.Jilik, kg, price})
		}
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
