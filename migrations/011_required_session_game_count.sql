ALTER TABLE sessions ADD COLUMN required_total_rounds INTEGER NOT NULL DEFAULT 1
  CHECK(typeof(required_total_rounds) = 'integer' AND required_total_rounds > 0);

-- Keep valid settings and recover missing counts without excluding existing reports.
UPDATE sessions
SET required_total_rounds = CASE
  WHEN typeof(total_rounds) = 'integer' AND total_rounds > 0 THEN total_rounds
  ELSE MAX(
    1,
    COALESCE((
      SELECT MAX(end_game)
      FROM game_results
      WHERE session_id = sessions.id AND deleted = 0
    ), 1),
    COALESCE((
      SELECT MAX(rounds)
      FROM results
      WHERE session_id = sessions.id AND deleted = 0 AND typeof(rounds) = 'integer'
    ), 1)
  )
END;

ALTER TABLE sessions DROP COLUMN total_rounds;
ALTER TABLE sessions RENAME COLUMN required_total_rounds TO total_rounds;
