ALTER TABLE catalog_countries
  ALTER COLUMN source_season TYPE jsonb
  USING to_jsonb(source_season);

ALTER TABLE catalog_divisions
  ALTER COLUMN competition_season TYPE jsonb
  USING to_jsonb(competition_season);

COMMENT ON COLUMN catalog_countries.source_season IS
  'Valor original de temporada_origem; conserva strings e anos numéricos sem coerção.';
COMMENT ON COLUMN catalog_divisions.competition_season IS
  'Valor original de temporada_competicao; conserva strings e anos numéricos sem coerção.';
