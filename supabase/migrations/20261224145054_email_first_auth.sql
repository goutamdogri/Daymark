ALTER TABLE daymark.email_codes
  ALTER COLUMN owner DROP NOT NULL,
  ADD COLUMN email text,
  ADD COLUMN confirmed boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT email_codes_identity CHECK (owner IS NOT NULL OR email IS NOT NULL),
  ADD CONSTRAINT email_codes_address_purpose UNIQUE (email, purpose);
