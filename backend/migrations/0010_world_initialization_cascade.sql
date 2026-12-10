ALTER TABLE save_world_players
  DROP CONSTRAINT save_world_players_account_id_save_id_club_id_fkey,
  ADD CONSTRAINT save_world_players_account_id_save_id_club_id_fkey
    FOREIGN KEY (account_id, save_id, club_id)
    REFERENCES save_world_clubs (account_id, save_id, club_id)
    ON DELETE CASCADE;

ALTER TABLE save_world_player_contracts
  DROP CONSTRAINT save_world_player_contracts_account_id_save_id_club_id_fkey,
  ADD CONSTRAINT save_world_player_contracts_account_id_save_id_club_id_fkey
    FOREIGN KEY (account_id, save_id, club_id)
    REFERENCES save_world_clubs (account_id, save_id, club_id)
    ON DELETE CASCADE;
