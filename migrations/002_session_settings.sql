-- Monetary configuration uses fixed precision, never floating point.
ALTER TABLE sessions ADD COLUMN base_units INTEGER NOT NULL DEFAULT 300
  CHECK (base_units > 0 AND base_units <= 100000000);
ALTER TABLE sessions ADD COLUMN tai_units INTEGER NOT NULL DEFAULT 100
  CHECK (tai_units > 0 AND tai_units <= 100000000);
ALTER TABLE sessions ADD COLUMN multiplier_units INTEGER NOT NULL DEFAULT 2500
  CHECK (multiplier_units > 0 AND multiplier_units <= 100000000);

-- Retain removed records for recovery and preserve monotonic edit versions.
ALTER TABLE sessions ADD COLUMN deleted_at TEXT;
ALTER TABLE sessions ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE results ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));

-- Deletion confirmation must reject participant/result changes made meanwhile.
CREATE TRIGGER participation_revision AFTER INSERT ON participation
BEGIN
  UPDATE sessions SET revision = revision + 1 WHERE id = NEW.session_id;
END;

CREATE TRIGGER result_insert_revision AFTER INSERT ON results
BEGIN
  UPDATE sessions SET revision = revision + 1 WHERE id = NEW.session_id;
END;

CREATE TRIGGER result_update_revision AFTER UPDATE ON results
BEGIN
  UPDATE sessions SET revision = revision + 1 WHERE id = NEW.session_id;
END;
