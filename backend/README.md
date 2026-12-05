# Ettapp — бэкенд (Go)

Площадка, где фермер выставляет животное, а покупатели делят тушу по жілікам.
Когда туша разобрана полностью, фермер разделывает её на следующее утро,
раскладывает по пакетам с именами, а мы везём в рефрижераторе до двери.

Стек: Go 1.24 (стандартный `net/http`), PostgreSQL 16 (`pgx`), Docker Compose.
Миграции применяются сами при старте.

## Запуск

```bash
cp .env.example .env        # поменяйте пароль и телефоны админов
docker compose up -d --build
curl localhost:8080/health  # {"status":"ok"}
# сайт: http://localhost:3000 (сервис web в docker-compose, см. ../frontend)
```

Для разработки вместо `up -d` запустите `docker compose watch`: бэкенд будет сам
пересобираться при изменении кода, а сайт обновляться сразу (подробнее в корневом README).

Без Docker: поднимите Postgres и запустите
`DATABASE_URL=postgres://... DEV_MODE=true go run ./cmd/api`.

Тесты (нужен Postgres, база будет очищена):

```bash
TEST_DATABASE_URL=postgres://ettapp:ettapp@localhost:5432/ettapp_test?sslmode=disable go test ./...
```

## Настройки (переменные окружения)

| Переменная | Что делает |
|---|---|
| `DATABASE_URL` | строка подключения к Postgres |
| `PORT` | порт, по умолчанию 8080 |
| `UPLOAD_DIR` | папка для фото животных |
| `ADMIN_PHONES` | телефоны админов (служба доставки), через запятую |
| `DEV_MODE` | `true` — код входа приходит в ответе API, а не по SMS |
| `CORS_ORIGIN` | адрес фронтенда, `*` по умолчанию |
| `SEED_DEMO` | `true` — заполнить пустую базу демо-фермами, тушами и заказами (телефоны +7 700 000 …) |

## Как устроено

**Вход по телефону.** `POST /api/auth/code` отправляет 4-значный код,
`POST /api/auth/verify` возвращает токен. Дальше заголовок
`Authorization: Bearer <токен>`. Одна учётка может и продавать, и покупать.
SMS-провайдер пока не подключён: код пишется в лог (см. `SMSSender` в `internal/app/app.go`).

**Туша и части.** Каждое животное делится на «слоты»:
12 жіліктер (жауырын, тоқпан, кәрі, жамбас, ортан, асықты × сол/оң)
плюс дополнительные части (мойын, омыртқа, қабырға сол/оң, төс, для коня жал и жая,
для коровы құйымшақ, для барана құйрық). Конь — 19 частей, корова и баран — 18.
Вес части = доля × вес туши, цена = вес × цена за кг. Доли в `internal/app/catalog.go`.

**Правила покупки.**
- Минимум один жілік на покупателя; дополнительные части только вместе с жіліком.
- Соғым (`whole_only=true`): фермер продаёт животное только целиком, покупатель берёт сразу все части.
- Одну часть нельзя продать дважды (блокировка туши в транзакции + первичный ключ).
- Пока туша не собрана, покупатель может отменить заказ целиком.
- Когда занята последняя часть, статус становится `full`, а `butcher_date` = следующий день (время Казахстана, UTC+5).

**Статусы туши:** `open` (идёт сбор) → `full` (собрано) → `packed` (фермер разделал и упаковал)
→ `shipping` (в пути) → `delivered`. `packed` ставит фермер, остальное — админ.
Доставку можно отмечать по каждому заказу; когда все доставлены, туша становится `delivered`.

**Кто что видит.** Телефоны и адреса покупателей видит только админ.
Фермер видит имена покупателей и список частей для каждого пакета.

## API

| Метод и путь | Кто | Что делает |
|---|---|---|
| `GET /api/catalog` | все | виды животных, пол, части и доли, статусы |
| `POST /api/auth/code` `{phone}` | все | отправить код |
| `POST /api/auth/verify` `{phone, code}` | все | получить токен |
| `GET /api/me`, `PATCH /api/me` `{name, address}` | вошедший | профиль |
| `GET /api/lots?status=open` | все | список туш (по умолчанию все недоставленные) |
| `GET /api/lots/{id}` | все | туша со всеми частями: `taken`, `mine` |
| `POST /api/lots` (multipart) | фермер | `species, sex, age_years, carcass_kg, price_per_kg, place, farmer_name, photo, whole_only` |
| `DELETE /api/lots/{id}` | фермер | снять, пока никто ничего не взял |
| `GET /api/farmer/lots` | фермер | мои животные |
| `GET /api/lots/{id}/packages` | фермер, админ | пакеты: имя покупателя и его части |
| `POST /api/lots/{id}/status` `{status}` | фермер/админ | `packed`, `shipping`, `delivered` |
| `POST /api/lots/{id}/claims` `{slots, name, address}` | покупатель | взять части, напр. `["jamb_L","neck"]` |
| `GET /api/my/orders` | покупатель | мои заказы |
| `DELETE /api/orders/{id}` | покупатель | отменить, пока туша не собрана |
| `GET /api/admin/deliveries` | админ | заказы с телефонами и адресами |
| `PATCH /api/admin/orders/{id}` `{delivery_status}` | админ | `waiting`, `shipping`, `delivered` |

Фото отдаются по `GET /uploads/<файл>` (поле `photo_url` у туши).

## Пример

```bash
API=localhost:8080
curl -s -XPOST $API/api/auth/code   -d '{"phone":"87011112233"}'          # dev_code в ответе
TOKEN=$(curl -s -XPOST $API/api/auth/verify -d '{"phone":"87011112233","code":"1234"}' | jq -r .token)
curl -s -XPOST $API/api/lots -H "Authorization: Bearer $TOKEN" \
  -F species=sheep -F sex=m -F age_years=1.5 -F carcass_kg=22 -F price_per_kg=3600 \
  -F place="Аршалынский р-н" -F farmer_name="Ерлан" -F photo=@sheep.jpg
curl -s -XPOST $API/api/lots/1/claims -H "Authorization: Bearer $TOKEN" \
  -d '{"slots":["jamb_L","jamb_R","neck"],"name":"Алма","address":"Астана, Кенесары 1"}'
```

## Что пока не сделано

- Оплата и комиссия (сознательно отложены).
- Реальная отправка SMS (нужен провайдер, напр. Mobizon или SMSC.kz).
- Срок жизни объявления: что делать, если туша не собралась за N дней.
- Голова, субпродукты и шкура: сейчас остаются у фермера.
