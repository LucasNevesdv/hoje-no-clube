-- Stable player-directory ordering needs a collation-aware name index.
-- catalog_players_name_idx uses text_pattern_ops for prefix search and cannot
-- supply ORDER BY lower(name), id for the world-scoped paged read model.
CREATE INDEX catalog_players_world_name_order_idx
  ON catalog_players (source_sha256, lower(name), id);
