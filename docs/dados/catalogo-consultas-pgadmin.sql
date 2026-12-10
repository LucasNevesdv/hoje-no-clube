-- Todas as consultas abaixo selecionam somente a versão completa ativa.

-- Países e divisões/grupos.
SELECT c.id AS country_id, c.name AS country, c.source_season,
       d.id AS division_id, d.name AS division,
       d.competition_season, d.pyramid_level
FROM catalog_import_versions v
JOIN catalog_countries c ON c.source_sha256 = v.source_sha256
LEFT JOIN catalog_divisions d
  ON d.source_sha256 = c.source_sha256 AND d.country_id = c.id
WHERE v.status = 'complete' AND v.is_active
ORDER BY c.name, d.source_order;

-- Clubes de um país e divisão. Troque 'Brasil' pelo país desejado.
SELECT c.id, c.name, c.reputation, c.top18_roster_strength,
       s.name AS stadium, s.estimated_capacity
FROM catalog_import_versions v
JOIN catalog_countries country ON country.source_sha256 = v.source_sha256
JOIN catalog_clubs c ON c.source_sha256 = v.source_sha256
  AND c.country_id = country.id
JOIN catalog_divisions d ON d.source_sha256 = c.source_sha256
  AND d.id = c.division_id
LEFT JOIN catalog_stadiums s ON s.source_sha256 = c.source_sha256
  AND s.club_id = c.id
WHERE v.status = 'complete' AND v.is_active
  AND country.name = 'Brasil'
  AND d.source_order = 0
ORDER BY c.name;

-- Perfil de clube com estádio, treinador e elenco.
SELECT c.id, c.name,
       s.source_id AS stadium_source_id, s.name AS stadium,
       s.estimated_capacity,
       t.id AS coach_id, t.name AS coach,
       t.overall AS coach_overall, t.attributes AS coach_attributes,
       p.id AS player_occurrence_id, p.name AS player,
       p.primary_position, p.secondary_positions, p.overall,
       p.attributes, p.financial_data, p.contract_data
FROM catalog_import_versions v
JOIN catalog_clubs c ON c.source_sha256 = v.source_sha256
LEFT JOIN catalog_stadiums s ON s.source_sha256 = c.source_sha256
  AND s.club_id = c.id
LEFT JOIN catalog_coaches t ON t.source_sha256 = c.source_sha256
  AND t.club_id = c.id
LEFT JOIN catalog_players p ON p.source_sha256 = c.source_sha256
  AND p.club_id = c.id AND NOT p.is_free
WHERE v.status = 'complete' AND v.is_active
  AND c.id = 'c_041c0b88ae3aff81'
ORDER BY p.source_index, p.id;

-- Jogadores livres, paginados.
SELECT p.id, p.name, p.primary_position, p.secondary_positions,
       p.overall, p.potential, p.financial_data, p.previous_club_id
FROM catalog_import_versions v
JOIN catalog_players p ON p.source_sha256 = v.source_sha256
WHERE v.status = 'complete' AND v.is_active AND p.is_free
ORDER BY p.overall DESC, lower(p.name), p.id
LIMIT 25 OFFSET 0;

-- Busca de atletas por prefixo, posição e faixa de overall.
SELECT p.id, p.name, p.club_id, p.is_free, p.primary_position,
       p.overall, p.base_age_2026, p.attributes
FROM catalog_import_versions v
JOIN catalog_players p ON p.source_sha256 = v.source_sha256
WHERE v.status = 'complete' AND v.is_active
  AND lower(p.name) LIKE lower('Alex') || '%'
  AND p.overall BETWEEN 60 AND 90
  AND EXISTS (
    SELECT 1 FROM catalog_player_positions pp
    WHERE pp.source_sha256 = p.source_sha256
      AND pp.player_id = p.id
      AND pp.position_code = 'CM'
  )
ORDER BY p.name, p.id
LIMIT 25 OFFSET 0;
