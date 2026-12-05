# Ettapp

Мясо напрямую от фермера: покупатели делят тушу по жілікам, фермер разделывает, мы доставляем до двери.

- [backend](backend/README.md) — API на Go + PostgreSQL
- [frontend](frontend/README.md) — сайт на HTML/CSS/JS (RU/KZ), схема туши, кабинеты

Быстрый старт: `cd backend && cp .env.example .env && docker compose up -d --build`,
затем откройте http://localhost:3000. Без Docker откройте `frontend/index.html`: сайт
заработает в демо-режиме.
