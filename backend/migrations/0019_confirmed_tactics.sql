-- No backfill: absence means the manager has not confirmed a lineup.
CREATE TABLE save_tactics (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  club_id text NOT NULL,
  confirmed jsonb NOT NULL CHECK (jsonb_typeof(confirmed)='object'
    AND jsonb_typeof(confirmed->'lineup')='object'
    AND jsonb_array_length(confirmed->'lineup'->'starters')=11
    AND jsonb_array_length(confirmed->'lineup'->'reserves')<=15),
  PRIMARY KEY(account_id,save_id,club_id),
  FOREIGN KEY(account_id,save_id) REFERENCES saves(account_id,id) ON DELETE CASCADE
);
GRANT SELECT,INSERT,UPDATE,DELETE ON save_tactics TO futebas_app;
