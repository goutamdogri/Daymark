ALTER TABLE daymark.accounts
  ADD COLUMN preferences jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN preference_version uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN goal_versions jsonb NOT NULL DEFAULT '[]';
ALTER TABLE daymark.entries
  ADD COLUMN measurements jsonb NOT NULL DEFAULT '[]';
