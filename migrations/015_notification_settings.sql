CREATE TABLE notification_categories (
  player_id TEXT NOT NULL REFERENCES players(id),
  category TEXT NOT NULL CHECK(category IN ('added','results','sessions','allSessions','payments','reminders','ranking')),
  enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
  PRIMARY KEY(player_id,category)
);
CREATE TABLE notification_ranks (
  player_id TEXT PRIMARY KEY REFERENCES players(id),
  place INTEGER NOT NULL CHECK(place > 0)
);
CREATE TABLE payment_reminders (
  payer_id TEXT NOT NULL REFERENCES players(id),
  payee_id TEXT NOT NULL REFERENCES players(id),
  sent_at INTEGER NOT NULL,
  PRIMARY KEY(payer_id,payee_id),
  CHECK(payer_id <> payee_id)
);
