import { ACTIVE_STATUSES } from '@/domain/types'

const active = ACTIVE_STATUSES.map((status) => `'${status}'`).join(', ')

/**
 * Sent as one message, so Postgres runs it as one transaction. The advisory lock
 * makes it safe when many serverless instances start at the same moment:
 * `IF NOT EXISTS` alone can still fail when two sessions create the same object.
 */
export const SCHEMA = `
SELECT pg_advisory_xact_lock(716309124);
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS mawid_sandbox (
  id text PRIMARY KEY,
  version bigint NOT NULL DEFAULT 1,
  settings jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS mawid_sandbox_expiry ON mawid_sandbox (expires_at);

CREATE TABLE IF NOT EXISTS mawid_entry (
  sandbox_id text NOT NULL REFERENCES mawid_sandbox (id) ON DELETE CASCADE,
  id text NOT NULL,
  business text NOT NULL,
  resource_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('booking', 'block')),
  status text NOT NULL CHECK (status IN (${active}, 'no_show', 'cancelled')),
  source text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  hold_until timestamptz NOT NULL,
  buffer_min integer NOT NULL,
  service_id text,
  customer jsonb NOT NULL,
  price integer NOT NULL,
  created_at timestamptz NOT NULL,
  offer_expires_at timestamptz,
  token text NOT NULL,
  client_key text NOT NULL,
  PRIMARY KEY (sandbox_id, id),
  CONSTRAINT mawid_entry_order CHECK (starts_at < ends_at AND ends_at <= hold_until),
  CONSTRAINT mawid_entry_once UNIQUE (sandbox_id, client_key),
  CONSTRAINT mawid_entry_no_overlap EXCLUDE USING gist (
    sandbox_id WITH =,
    business WITH =,
    resource_id WITH =,
    tstzrange(starts_at, hold_until) WITH &&
  ) WHERE (status IN (${active}))
);
CREATE INDEX IF NOT EXISTS mawid_entry_token ON mawid_entry (token) WHERE token <> '';

CREATE TABLE IF NOT EXISTS mawid_waiting (
  sandbox_id text NOT NULL REFERENCES mawid_sandbox (id) ON DELETE CASCADE,
  id text NOT NULL,
  business text NOT NULL,
  day text NOT NULL,
  service_id text NOT NULL,
  resource_id text NOT NULL,
  customer jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('waiting', 'offered', 'accepted', 'left')),
  entry_id text,
  created_at timestamptz NOT NULL,
  token text NOT NULL UNIQUE,
  client_key text NOT NULL,
  PRIMARY KEY (sandbox_id, id),
  UNIQUE (sandbox_id, client_key)
);

CREATE TABLE IF NOT EXISTS mawid_rate (
  key text PRIMARY KEY,
  since timestamptz NOT NULL,
  hits integer NOT NULL
);

CREATE TABLE IF NOT EXISTS mawid_content (
  id text PRIMARY KEY,
  doc jsonb NOT NULL,
  version integer NOT NULL,
  updated_at timestamptz NOT NULL
);
`
