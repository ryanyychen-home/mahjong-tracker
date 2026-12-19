ALTER TABLE devices ADD COLUMN notification_id TEXT;
ALTER TABLE devices ADD COLUMN notification_enabled INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX devices_notification_id ON devices(notification_id);
CREATE TABLE notification_outbox (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  command TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE notification_preferences (
  player_id TEXT PRIMARY KEY REFERENCES players(id),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);
