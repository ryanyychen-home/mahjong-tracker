ALTER TABLE players ADD COLUMN title TEXT NOT NULL DEFAULT '' CHECK(length(title) <= 7);
