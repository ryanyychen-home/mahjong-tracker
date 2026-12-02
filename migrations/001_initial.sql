CREATE TABLE players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  zelle TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE devices (
  token_hash TEXT PRIMARY KEY,
  player_id TEXT REFERENCES players(id),
  admin_until INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  total_rounds INTEGER CHECK(total_rounds > 0),
  finalized INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','settled')),
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE participation (
  session_id TEXT REFERENCES sessions(id),
  player_id TEXT REFERENCES players(id),
  PRIMARY KEY(session_id, player_id)
);

CREATE TABLE results (
  session_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK(abs(points) <= 100000000000),
  rounds INTEGER NOT NULL CHECK(rounds > 0),
  version INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY(session_id,player_id) REFERENCES participation(session_id,player_id),
  PRIMARY KEY(session_id,player_id)
);

CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE INDEX sessions_order ON sessions(date, created_at, id);
