CREATE TABLE IF NOT EXISTS accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text UNIQUE NOT NULL, password_hash text NOT NULL, verified boolean DEFAULT false NOT NULL
);
CREATE TABLE IF NOT EXISTS email_codes (
 digest text PRIMARY KEY, owner uuid REFERENCES accounts ON DELETE CASCADE,
 email text, confirmed boolean NOT NULL DEFAULT false,
 CHECK(owner IS NOT NULL OR email IS NOT NULL), UNIQUE(email,purpose),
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
