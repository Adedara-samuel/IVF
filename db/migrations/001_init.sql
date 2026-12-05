-- Overcare IVF — core schema.
--
-- Every hospital (tenant) is isolated by the `hospital` column; the platform console uses the reserved
-- hospital key '__platform__'. Clinical and financial records are stored one row per record, validated
-- against the app's Zod schemas before they are written, and versioned with a global change counter (`rev`)
-- so clients can pull only what changed since their last sync.

CREATE SEQUENCE IF NOT EXISTS record_order_seq;
CREATE SEQUENCE IF NOT EXISTS record_rev_seq;

CREATE TABLE IF NOT EXISTS hospitals (
  slug        text PRIMARY KEY,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  seeded_at   timestamptz
);

-- One row per record (patient, cycle, payment, …). `ord` keeps insertion order; `rev` changes on every write.
CREATE TABLE IF NOT EXISTS records (
  hospital    text        NOT NULL,
  store       text        NOT NULL,
  collection  text        NOT NULL,
  id          text        NOT NULL,
  data        jsonb       NOT NULL,
  ord         bigint      NOT NULL DEFAULT nextval('record_order_seq'),
  rev         bigint      NOT NULL DEFAULT nextval('record_rev_seq'),
  deleted     boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text,
  PRIMARY KEY (hospital, store, collection, id)
);
CREATE INDEX IF NOT EXISTS records_hospital_updated ON records (hospital, updated_at);
CREATE INDEX IF NOT EXISTS records_store_order ON records (hospital, store, ord) WHERE NOT deleted;

-- Non-list state of a store (e.g. clinic settings, permission matrix, gateway fees).
CREATE TABLE IF NOT EXISTS store_meta (
  hospital    text        NOT NULL,
  store       text        NOT NULL,
  data        jsonb       NOT NULL,
  version     integer     NOT NULL DEFAULT 1,
  rev         bigint      NOT NULL DEFAULT nextval('record_rev_seq'),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text,
  PRIMARY KEY (hospital, store)
);

-- Hospital staff passwords (scrypt). Staff profiles themselves live in records (store 'staff').
CREATE TABLE IF NOT EXISTS credentials (
  hospital       text        NOT NULL,
  staff_id       text        NOT NULL,
  password_hash  text        NOT NULL,
  changed_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (hospital, staff_id)
);

-- Platform (super admin) accounts.
CREATE TABLE IF NOT EXISTS platform_users (
  email          text PRIMARY KEY,
  name           text NOT NULL,
  password_hash  text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash     text PRIMARY KEY,
  kind           text        NOT NULL CHECK (kind IN ('staff', 'platform')),
  hospital       text,
  staff_id       text,
  email          text        NOT NULL,
  role           text,
  verified       boolean     NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at   timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  ip             text,
  user_agent     text
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions (expires_at);

-- Server-side trail of every write (who changed which record, when). Complements the in-app audit log.
CREATE TABLE IF NOT EXISTS change_log (
  id          bigserial PRIMARY KEY,
  hospital    text        NOT NULL,
  store       text        NOT NULL,
  collection  text,
  record_id   text,
  op          text        NOT NULL,
  actor       text,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS change_log_hospital_at ON change_log (hospital, at DESC);

CREATE TABLE IF NOT EXISTS schema_migrations (
  name        text PRIMARY KEY,
  applied_at  timestamptz NOT NULL DEFAULT now()
);
