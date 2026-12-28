-- Existing reports remain four-circle games, including historical attendance.
-- Partial attendance is entered separately for a single game.
ALTER TABLE game_results ADD COLUMN rounds_played INTEGER NOT NULL DEFAULT 4
  CHECK(rounds_played IN (1,2,3,4) AND (rounds_played = 4 OR start_game = end_game));
