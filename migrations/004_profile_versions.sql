-- Detect stale profile edits across browsers without changing profile identity.
ALTER TABLE players ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
