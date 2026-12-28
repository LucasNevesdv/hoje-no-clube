CREATE INDEX save_world_matches_scheduled_home_idx
  ON save_world_matches (account_id, save_id, home_club_id, match_date, match_id)
  WHERE state='scheduled';
CREATE INDEX save_world_matches_scheduled_away_idx
  ON save_world_matches (account_id, save_id, away_club_id, match_date, match_id)
  WHERE state='scheduled';

-- The editions FK guarantees the row. The optional join lets PostgreSQL remove
-- it when clock queries need only a match ID and date.
CREATE OR REPLACE VIEW save_world_calendar_matches AS
SELECT m.account_id,m.save_id,m.edition_id,m.match_id,m.home_club_id,m.away_club_id,m.state,
  m.match_date,
  e.definition->'edition'->>'competitionId' AS competition_id,
  COALESCE(e.definition->'edition'->>'name',e.definition->'edition'->>'competitionName',
    e.definition->'edition'->>'competitionId') AS competition_name
FROM save_world_matches m LEFT JOIN save_world_editions e USING(account_id,save_id,edition_id)
WHERE m.state='confirmed' OR NOT EXISTS (
  SELECT 1 FROM save_calendar_match_dates d WHERE d.account_id=m.account_id AND d.save_id=m.save_id
    AND d.edition_id=m.edition_id AND d.match_id=m.match_id
)
UNION ALL
SELECT d.account_id,d.save_id,d.edition_id,d.match_id,
  COALESCE(m.home_club_id,d.home_club_id),COALESCE(m.away_club_id,d.away_club_id),'scheduled',d.scheduled_on,
  CASE WHEN m.match_id IS NULL THEN d.competition_id ELSE e.definition->'edition'->>'competitionId' END,
  CASE WHEN m.match_id IS NULL THEN d.competition_id ELSE
    COALESCE(e.definition->'edition'->>'name',e.definition->'edition'->>'competitionName',
      e.definition->'edition'->>'competitionId') END
FROM save_calendar_match_dates d
LEFT JOIN save_world_matches m USING(account_id,save_id,edition_id,match_id)
LEFT JOIN save_world_editions e ON e.account_id=m.account_id AND e.save_id=m.save_id AND e.edition_id=m.edition_id
WHERE m.state='scheduled' OR (m.match_id IS NULL AND d.scheduled_on IS NOT NULL);
