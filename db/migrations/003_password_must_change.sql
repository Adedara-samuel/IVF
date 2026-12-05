-- Passwords issued by someone else (initial accounts, admin resets) must be replaced by the user.
ALTER TABLE credentials ADD COLUMN IF NOT EXISTS must_change boolean NOT NULL DEFAULT false;
