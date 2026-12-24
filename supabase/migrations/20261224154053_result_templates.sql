ALTER TABLE daymark.accounts
  ADD COLUMN result_templates text[] NOT NULL DEFAULT '{}';
