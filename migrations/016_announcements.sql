CREATE TABLE announcements (
  id TEXT PRIMARY KEY,
  message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 500),
  version INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_by TEXT REFERENCES players(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX one_active_announcement ON announcements(active) WHERE active=1;

ALTER TABLE notification_categories RENAME TO previous_notification_categories;
CREATE TABLE notification_categories (
  player_id TEXT NOT NULL REFERENCES players(id),
  category TEXT NOT NULL CHECK(category IN ('added','results','sessions','allSessions','payments','reminders','ranking','announcements')),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  PRIMARY KEY(player_id,category)
);
INSERT INTO notification_categories SELECT * FROM previous_notification_categories;
DROP TABLE previous_notification_categories;
