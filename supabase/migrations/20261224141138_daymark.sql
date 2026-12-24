CREATE SCHEMA daymark;
REVOKE ALL ON SCHEMA daymark FROM PUBLIC, anon, authenticated;
CREATE ROLE daymark_api LOGIN CONNECTION LIMIT 8;
GRANT USAGE ON SCHEMA daymark TO daymark_api;
ALTER ROLE daymark_api SET search_path = daymark, pg_catalog;
SET LOCAL search_path = daymark, pg_catalog;
CREATE TABLE IF NOT EXISTS accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text UNIQUE NOT NULL, password_hash text NOT NULL, verified boolean DEFAULT false NOT NULL
);
CREATE TABLE IF NOT EXISTS email_codes (
 digest text PRIMARY KEY, owner uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
 attempts int NOT NULL DEFAULT 0, sent_at timestamptz NOT NULL DEFAULT now(), purpose text NOT NULL, expires timestamptz NOT NULL, UNIQUE(owner,purpose)
);
CREATE TABLE IF NOT EXISTS sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
 access_hash text UNIQUE NOT NULL, access_until timestamptz NOT NULL,
 idle_until timestamptz NOT NULL, deadline timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
CREATE TABLE IF NOT EXISTS refresh_tokens (
 digest text PRIMARY KEY, session_id uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
 used boolean DEFAULT false NOT NULL
);
CREATE INDEX IF NOT EXISTS tokens_session ON refresh_tokens(session_id);
CREATE TABLE IF NOT EXISTS entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
 title text NOT NULL, notes text NOT NULL, start_at timestamptz NOT NULL, end_at timestamptz NOT NULL,
 outcomes jsonb NOT NULL, CHECK(end_at>start_at)
);
CREATE INDEX IF NOT EXISTS entries_day ON entries(owner,start_at);

REVOKE ALL ON ALL TABLES IN SCHEMA daymark FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA daymark TO daymark_api;
ALTER TABLE daymark.accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_only ON daymark.accounts FOR ALL TO daymark_api USING (true) WITH CHECK (true);
ALTER TABLE daymark.sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_only ON daymark.sessions FOR ALL TO daymark_api USING (true) WITH CHECK (true);
ALTER TABLE daymark.refresh_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_only ON daymark.refresh_tokens FOR ALL TO daymark_api USING (true) WITH CHECK (true);
ALTER TABLE daymark.entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_only ON daymark.entries FOR ALL TO daymark_api USING (true) WITH CHECK (true);
ALTER TABLE daymark.email_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_only ON daymark.email_codes FOR ALL TO daymark_api USING (true) WITH CHECK (true);
