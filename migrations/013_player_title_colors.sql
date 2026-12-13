ALTER TABLE players ADD COLUMN title_color TEXT NOT NULL DEFAULT 'lavender'
  CHECK(title_color IN ('lavender', 'mint', 'sky', 'rose', 'peach', 'slate'));
