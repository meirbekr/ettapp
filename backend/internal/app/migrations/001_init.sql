CREATE TABLE users (
    id         BIGSERIAL PRIMARY KEY,
    phone      TEXT NOT NULL UNIQUE,
    name       TEXT NOT NULL DEFAULT '',
    address    TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One-time SMS codes for phone login.
CREATE TABLE auth_codes (
    phone      TEXT PRIMARY KEY,
    code_hash  TEXT NOT NULL,
    attempts   INT NOT NULL DEFAULT 0,
    sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);

-- A lot is one animal posted by a farmer. Status flow:
-- open -> full -> packed -> shipping -> delivered
CREATE TABLE lots (
    id           BIGSERIAL PRIMARY KEY,
    farmer_id    BIGINT NOT NULL REFERENCES users(id),
    species      TEXT NOT NULL CHECK (species IN ('horse','cow','sheep')),
    sex          TEXT NOT NULL,
    age_years    DOUBLE PRECISION NOT NULL,
    carcass_kg   DOUBLE PRECISION NOT NULL,
    price_per_kg INT NOT NULL,
    place        TEXT NOT NULL,
    photo        TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open','full','packed','shipping','delivered')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    full_at      TIMESTAMPTZ,
    packed_at    TIMESTAMPTZ,
    shipping_at  TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ
);
CREATE INDEX lots_status_idx ON lots(status);
CREATE INDEX lots_farmer_idx ON lots(farmer_id);

-- One order per buyer per lot; it becomes one package with the buyer's name.
CREATE TABLE orders (
    id              BIGSERIAL PRIMARY KEY,
    lot_id          BIGINT NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
    buyer_id        BIGINT NOT NULL REFERENCES users(id),
    name            TEXT NOT NULL,
    phone           TEXT NOT NULL,
    address         TEXT NOT NULL,
    delivery_status TEXT NOT NULL DEFAULT 'waiting'
                    CHECK (delivery_status IN ('waiting','shipping','delivered')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (lot_id, buyer_id)
);
CREATE INDEX orders_buyer_idx ON orders(buyer_id);

-- One row per claimed piece (slot) of a carcass. The primary key makes
-- double-selling the same жілік impossible.
CREATE TABLE claims (
    lot_id   BIGINT NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
    slot     TEXT NOT NULL,
    order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    kg       DOUBLE PRECISION NOT NULL,
    price    INT NOT NULL,
    PRIMARY KEY (lot_id, slot)
);
CREATE INDEX claims_order_idx ON claims(order_id);
