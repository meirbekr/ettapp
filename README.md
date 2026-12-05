# Ettapp

Мясо напрямую от фермера: покупатели делят тушу по жілікам, фермер разделывает, мы доставляем до двери.

- [backend](backend/README.md) — API на Go + PostgreSQL
- [frontend](frontend/README.md) — сайт на HTML/CSS/JS (RU/KZ), схема туши, кабинеты

Быстрый старт: `cd backend && cp .env.example .env && docker compose up -d --build`,
затем откройте http://localhost:3000. Без Docker откройте `frontend/index.html`: сайт
заработает в демо-режиме.

## Чтобы изменения подхватывались сами

Запустите один раз (в PowerShell или терминале, из папки `backend`):

```bash
docker compose watch
```

Оставьте окно открытым. Теперь после `git pull` или любой правки:

- **сайт** (`frontend/`) обновляется сразу, достаточно обновить страницу в браузере (F5);
- **бэкенд** (`backend/cmd`, `backend/internal`, `go.mod`) сам пересобирается и перезапускается
  за 20–60 секунд, новые миграции базы применяются при старте;
- **nginx.conf** — контейнер `web` перезапускается сам.

Остановить: `Ctrl+C` в этом окне (контейнеры при этом продолжат работать, выключить их:
`docker compose down`). Нужен Docker Desktop 4.24 или новее.
