-- Historical reports cover the whole session while retaining actual attendance
-- for rotating players. Never split or evenly distribute their original score.
ALTER TABLE game_results ADD COLUMN participation_rounds INTEGER
  CHECK(participation_rounds IS NULL OR (participation_rounds > 0 AND participation_rounds <= 1000000));

INSERT INTO game_results(id,session_id,player_id,start_game,end_game,points,note,participation_rounds)
SELECT 'whole-session-' || r.session_id || '-' || r.player_id,
       r.session_id,r.player_id,1,COALESCE(s.total_rounds,r.rounds),r.points,r.note,r.rounds
FROM results r JOIN sessions s ON s.id=r.session_id
WHERE s.recording_mode='total' AND r.deleted=0;

UPDATE results SET version=version+1
WHERE session_id IN (SELECT id FROM sessions WHERE recording_mode='total');
UPDATE sessions SET recording_mode='ranges',version=version+1,revision=revision+1
WHERE recording_mode='total';
