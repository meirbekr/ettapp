-- Соғым: фермер выставляет животное только целиком, его берёт один покупатель.
ALTER TABLE lots ADD COLUMN whole_only BOOLEAN NOT NULL DEFAULT false;
