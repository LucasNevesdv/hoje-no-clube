ALTER TABLE identity_candidate_pairs
  ALTER COLUMN normalized_name DROP NOT NULL;

ALTER TABLE identity_candidate_pairs
  ADD COLUMN candidate_sources text[] NOT NULL DEFAULT ARRAY[]::text[];

COMMENT ON COLUMN identity_candidate_pairs.candidate_sources IS
  'Sinais que geraram o par, por exemplo nome normalizado e referência repetida da auditoria; nenhum confirma identidade.';
