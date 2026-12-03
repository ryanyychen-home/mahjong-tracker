-- Keep participation and result versions when players leave and later rejoin.
ALTER TABLE participation ADD COLUMN left_at TEXT;

CREATE TRIGGER participation_status_revision AFTER UPDATE OF left_at ON participation
WHEN OLD.left_at IS NOT NEW.left_at
BEGIN
  UPDATE sessions SET revision = revision + 1 WHERE id = NEW.session_id;
END;
