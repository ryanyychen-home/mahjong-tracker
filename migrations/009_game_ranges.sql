-- Keep existing session totals intact; ranges are enabled for new sessions explicitly.
ALTER TABLE sessions ADD COLUMN recording_mode TEXT NOT NULL DEFAULT 'total'
  CHECK(recording_mode IN ('total','ranges'));
CREATE TABLE game_results (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  start_game INTEGER NOT NULL CHECK(start_game > 0 AND start_game <= 1000000),
  end_game INTEGER NOT NULL CHECK(end_game >= start_game AND end_game <= 1000000),
  points INTEGER NOT NULL CHECK(abs(points) <= 100000000000),
  note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 500),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1)),
  FOREIGN KEY(session_id,player_id) REFERENCES participation(session_id,player_id)
);
CREATE INDEX game_results_player ON game_results(session_id,player_id,deleted,start_game);
