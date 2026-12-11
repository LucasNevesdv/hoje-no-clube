ALTER TABLE save_world_matches
  ADD COLUMN home_red_cards smallint NOT NULL DEFAULT 0 CHECK (home_red_cards >= 0),
  ADD COLUMN away_red_cards smallint NOT NULL DEFAULT 0 CHECK (away_red_cards >= 0),
  ADD COLUMN home_yellow_cards smallint NOT NULL DEFAULT 0 CHECK (home_yellow_cards >= 0),
  ADD COLUMN away_yellow_cards smallint NOT NULL DEFAULT 0 CHECK (away_yellow_cards >= 0);
