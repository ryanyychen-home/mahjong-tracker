-- Existing duplicate profiles are retained; the migration assigns the shared
-- normalized key to the first profile so new duplicates are still rejected.
ALTER TABLE players ADD COLUMN name_key TEXT;

CREATE UNIQUE INDEX players_unique_name
  ON players(name_key)
  WHERE name_key IS NOT NULL;
