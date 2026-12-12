-- Sandiq schema. Every statement is safe to run again.

CREATE TABLE IF NOT EXISTS users (
  id              BIGSERIAL PRIMARY KEY,
  tg_id           BIGINT UNIQUE,
  web_token_hash  TEXT UNIQUE,
  slug            TEXT UNIQUE,
  name            TEXT,
  region          TEXT,
  lang            TEXT NOT NULL DEFAULT 'uz',
  skin            TEXT NOT NULL DEFAULT 'qizil',
  letters_count   INT NOT NULL DEFAULT 0,
  pending_letters INT NOT NULL DEFAULT 0,
  can_write       BOOLEAN NOT NULL DEFAULT FALSE,
  ref_user_id     BIGINT,
  flow            JSONB NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  chest_at        TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS letters (
  id             BIGSERIAL PRIMARY KEY,
  public_id      TEXT NOT NULL UNIQUE,
  chest_user_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_user_id   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  from_name      TEXT NOT NULL,
  prompt         TEXT NOT NULL DEFAULT '',
  body           TEXT NOT NULL,
  seal           TEXT NOT NULL,
  hidden         BOOLEAN NOT NULL DEFAULT FALSE,
  flagged        BOOLEAN NOT NULL DEFAULT FALSE,
  checked        BOOLEAN NOT NULL DEFAULT FALSE,
  thanked        BOOLEAN NOT NULL DEFAULT FALSE,
  ip_hash        TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS letters_chest_idx ON letters (chest_user_id, id);
CREATE INDEX IF NOT EXISTS letters_from_idx ON letters (from_user_id, created_at);
CREATE INDEX IF NOT EXISTS letters_ip_idx ON letters (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS letters_unchecked_idx ON letters (id) WHERE NOT checked;

-- Things a person owns: a chest skin, a letter design, or a Qorbobo video for one child.
CREATE TABLE IF NOT EXISTS purchases (
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item        TEXT NOT NULL,
  detail      TEXT NOT NULL DEFAULT '',
  order_id    BIGINT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item, detail)
);

-- Payments in so'm: by card transfer (a person checks the receipt) or through a payment service.
CREATE TABLE IF NOT EXISTS orders (
  id           BIGSERIAL PRIMARY KEY,
  code         TEXT NOT NULL UNIQUE,
  user_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,
  tg_id        BIGINT,
  item         TEXT NOT NULL,
  detail       TEXT NOT NULL DEFAULT '',
  payload      JSONB NOT NULL DEFAULT '{}',
  amount       INT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'new',
  method       TEXT,
  receipt      TEXT,
  admin_msg    JSONB,
  decided_by   BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id, created_at);

CREATE TABLE IF NOT EXISTS tabriks (
  id          TEXT PRIMARY KEY,
  user_id     BIGINT REFERENCES users(id) ON DELETE CASCADE,
  to_name     TEXT NOT NULL DEFAULT '',
  from_name   TEXT NOT NULL DEFAULT '',
  greeting    TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL,
  design      TEXT NOT NULL,
  opens       INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Telegram keeps uploaded files; we keep their ids so the same picture or video is uploaded once.
CREATE TABLE IF NOT EXISTS media_cache (
  key         TEXT PRIMARY KEY,
  file_id     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Messages the bot still has to send. dedupe keeps one-time messages one-time.
CREATE TABLE IF NOT EXISTS notif_jobs (
  id       BIGSERIAL PRIMARY KEY,
  user_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind     TEXT NOT NULL,
  payload  JSONB NOT NULL DEFAULT '{}',
  dedupe   TEXT NOT NULL,
  run_at   TIMESTAMPTZ NOT NULL,
  status   TEXT NOT NULL DEFAULT 'due',
  tries    INT NOT NULL DEFAULT 0,
  sent_at  TIMESTAMPTZ,
  UNIQUE (user_id, kind, dedupe)
);
CREATE INDEX IF NOT EXISTS notif_due_idx ON notif_jobs (run_at) WHERE status = 'due';

CREATE TABLE IF NOT EXISTS region_counts (
  region   TEXT PRIMARY KEY,
  letters  BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS meta (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
