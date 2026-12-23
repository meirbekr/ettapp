// Копия ответа GET /api/catalog (backend/internal/app/catalog.go) для демо-режима без сервера.
// Если меняете доли или состав доли в catalog.go, обновите и этот файл.
window.ETT_DEMO_CATALOG = {
 "share_mix": [
  {
   "key": "meat",
   "name": "Жұмсақ ет / жіліктер",
   "name_ru": "сочная мякоть / жіліктер",
   "pct": 60,
   "parts": [
    "ortan",
    "jamb",
    "jaur",
    "tokp",
    "asyq",
    "kari",
    "jaya",
    "jal",
    "tail"
   ]
  },
  {
   "key": "rib",
   "name": "Қабырға / төс",
   "name_ru": "рёбра и грудинка",
   "pct": 25,
   "parts": [
    "rib",
    "brisket"
   ]
  },
  {
   "key": "bone",
   "name": "Сорпалық сүйек",
   "name_ru": "суповая кость",
   "pct": 15,
   "parts": [
    "neck",
    "spine"
   ]
  }
 ],
 "species": [
  {
   "key": "horse",
   "name": "Жылқы",
   "sex": [
    {
     "key": "c",
     "name": "Ат (мерин)"
    },
    {
     "key": "f",
     "name": "Бие (кобыла)"
    },
    {
     "key": "m",
     "name": "Айғыр (жеребец)"
    }
   ],
   "parts": [
    {
     "key": "jaur",
     "name": "Жауырын",
     "name_ru": "лопатка",
     "share_pct": 5.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "tokp",
     "name": "Тоқпан жілік",
     "name_ru": "плечевая",
     "share_pct": 4,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "kari",
     "name": "Кәрі жілік",
     "name_ru": "предплечье",
     "share_pct": 2.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "jamb",
     "name": "Жамбас",
     "name_ru": "тазовая",
     "share_pct": 6,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "ortan",
     "name": "Ортан жілік",
     "name_ru": "бедро",
     "share_pct": 7.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "asyq",
     "name": "Асықты жілік",
     "name_ru": "голень",
     "share_pct": 4,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "jal",
     "name": "Жал",
     "name_ru": "гривный жир",
     "share_pct": 1,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "neck",
     "name": "Мойын",
     "name_ru": "шея",
     "share_pct": 7,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "spine",
     "name": "Омыртқа",
     "name_ru": "хребет",
     "share_pct": 8,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "jaya",
     "name": "Жая",
     "name_ru": "крупный жир",
     "share_pct": 4,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "rib",
     "name": "Қазы-қабырға",
     "name_ru": "рёбра с казы",
     "share_pct": 8,
     "paired": true,
     "is_jilik": false
    },
    {
     "key": "brisket",
     "name": "Төс",
     "name_ru": "грудинка",
     "share_pct": 5,
     "paired": false,
     "is_jilik": false
    }
   ],
   "shares": 12,
   "even_cut": true
  },
  {
   "key": "cow",
   "name": "Сиыр",
   "sex": [
    {
     "key": "f",
     "name": "Сиыр (корова)"
    },
    {
     "key": "m",
     "name": "Бұқа (бык)"
    },
    {
     "key": "c",
     "name": "Өгіз (вол)"
    }
   ],
   "parts": [
    {
     "key": "jaur",
     "name": "Жауырын",
     "name_ru": "лопатка",
     "share_pct": 5.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "tokp",
     "name": "Тоқпан жілік",
     "name_ru": "плечевая",
     "share_pct": 4,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "kari",
     "name": "Кәрі жілік",
     "name_ru": "предплечье",
     "share_pct": 2.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "jamb",
     "name": "Жамбас",
     "name_ru": "тазовая",
     "share_pct": 6,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "ortan",
     "name": "Ортан жілік",
     "name_ru": "бедро",
     "share_pct": 7.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "asyq",
     "name": "Асықты жілік",
     "name_ru": "голень",
     "share_pct": 4,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "neck",
     "name": "Мойын",
     "name_ru": "шея",
     "share_pct": 6,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "spine",
     "name": "Омыртқа",
     "name_ru": "хребет",
     "share_pct": 9,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "tail",
     "name": "Құйымшақ",
     "name_ru": "крестец",
     "share_pct": 3,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "rib",
     "name": "Қабырға",
     "name_ru": "рёбра",
     "share_pct": 9,
     "paired": true,
     "is_jilik": false
    },
    {
     "key": "brisket",
     "name": "Төс",
     "name_ru": "грудинка",
     "share_pct": 5,
     "paired": false,
     "is_jilik": false
    }
   ],
   "shares": 18,
   "even_cut": false
  },
  {
   "key": "sheep",
   "name": "Қой",
   "sex": [
    {
     "key": "m",
     "name": "Қошқар (баран)"
    },
    {
     "key": "f",
     "name": "Саулық (овца)"
    },
    {
     "key": "c",
     "name": "Ісек (валух)"
    }
   ],
   "parts": [
    {
     "key": "jaur",
     "name": "Жауырын",
     "name_ru": "лопатка",
     "share_pct": 5.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "tokp",
     "name": "Тоқпан жілік",
     "name_ru": "плечевая",
     "share_pct": 4,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "kari",
     "name": "Кәрі жілік",
     "name_ru": "предплечье",
     "share_pct": 2.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "jamb",
     "name": "Жамбас",
     "name_ru": "тазовая",
     "share_pct": 6,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "ortan",
     "name": "Ортан жілік",
     "name_ru": "бедро",
     "share_pct": 7.5,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "asyq",
     "name": "Асықты жілік",
     "name_ru": "голень",
     "share_pct": 4,
     "paired": true,
     "is_jilik": true
    },
    {
     "key": "neck",
     "name": "Мойын",
     "name_ru": "шея",
     "share_pct": 6,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "spine",
     "name": "Омыртқа",
     "name_ru": "хребет",
     "share_pct": 9,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "tail",
     "name": "Құйрық",
     "name_ru": "курдюк",
     "share_pct": 5,
     "paired": false,
     "is_jilik": false
    },
    {
     "key": "rib",
     "name": "Қабырға",
     "name_ru": "рёбра",
     "share_pct": 8,
     "paired": true,
     "is_jilik": false
    },
    {
     "key": "brisket",
     "name": "Төс",
     "name_ru": "грудинка",
     "share_pct": 5,
     "paired": false,
     "is_jilik": false
    }
   ],
   "shares": 4,
   "even_cut": false
  }
 ],
 "statuses": [
  {
   "key": "open",
   "name": "Идёт сбор"
  },
  {
   "key": "full",
   "name": "Собрано, разделка утром"
  },
  {
   "key": "packed",
   "name": "Разделано и упаковано"
  },
  {
   "key": "shipping",
   "name": "В пути"
  },
  {
   "key": "delivered",
   "name": "Доставлено"
  }
 ]
}
;
