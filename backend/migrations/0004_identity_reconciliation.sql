CREATE TABLE identity_occurrence_assignments (
  source_sha256 text NOT NULL,
  occurrence_id text NOT NULL,
  original_person_id uuid NOT NULL,
  person_id uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (source_sha256, occurrence_id),
  FOREIGN KEY (source_sha256, occurrence_id)
    REFERENCES catalog_players (source_sha256, id) ON DELETE CASCADE
);

CREATE INDEX identity_occurrence_person_idx
  ON identity_occurrence_assignments (source_sha256, person_id, occurrence_id);

CREATE TABLE identity_candidate_pairs (
  source_sha256 text NOT NULL,
  candidate_id text NOT NULL,
  left_occurrence_id text NOT NULL,
  right_occurrence_id text NOT NULL,
  normalized_name text NOT NULL,
  signals jsonb NOT NULL,
  first_detected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_detected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (source_sha256, candidate_id),
  UNIQUE (source_sha256, left_occurrence_id, right_occurrence_id),
  CHECK (left_occurrence_id < right_occurrence_id),
  FOREIGN KEY (source_sha256, left_occurrence_id)
    REFERENCES catalog_players (source_sha256, id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, right_occurrence_id)
    REFERENCES catalog_players (source_sha256, id) ON DELETE CASCADE
);

CREATE INDEX identity_candidates_name_idx
  ON identity_candidate_pairs (source_sha256, normalized_name, candidate_id);
CREATE INDEX identity_candidates_recent_idx
  ON identity_candidate_pairs (source_sha256, last_detected_at DESC, candidate_id);

CREATE TABLE identity_decisions (
  decision_id uuid PRIMARY KEY,
  source_sha256 text NOT NULL,
  candidate_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  decision_type text NOT NULL CHECK (
    decision_type IN ('same_person', 'different_people', 'incorrect_reference', 'pending_evidence')
  ),
  justification text NOT NULL CHECK (length(trim(justification)) >= 8),
  evidence jsonb NOT NULL CHECK (jsonb_typeof(evidence) = 'array' AND jsonb_array_length(evidence) > 0),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  incorrect_occurrence_id text,
  valid_link_occurrence_id text,
  valid_link_club_id text,
  link_reference text,
  supersedes_decision_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (source_sha256, candidate_id, revision),
  FOREIGN KEY (source_sha256, candidate_id)
    REFERENCES identity_candidate_pairs (source_sha256, candidate_id) ON DELETE CASCADE,
  FOREIGN KEY (source_sha256, incorrect_occurrence_id)
    REFERENCES catalog_players (source_sha256, id),
  FOREIGN KEY (source_sha256, valid_link_occurrence_id)
    REFERENCES catalog_players (source_sha256, id),
  FOREIGN KEY (source_sha256, valid_link_club_id)
    REFERENCES catalog_clubs (source_sha256, id),
  FOREIGN KEY (supersedes_decision_id)
    REFERENCES identity_decisions (decision_id),
  CHECK (valid_link_occurrence_id IS NULL OR length(trim(link_reference)) > 0),
  CHECK (decision_type <> 'incorrect_reference' OR incorrect_occurrence_id IS NOT NULL),
  CHECK (decision_type <> 'incorrect_reference' OR length(trim(link_reference)) > 0)
);

CREATE INDEX identity_decisions_latest_idx
  ON identity_decisions (source_sha256, candidate_id, revision DESC);

CREATE TABLE identity_assignment_history (
  history_id uuid PRIMARY KEY,
  source_sha256 text NOT NULL,
  occurrence_id text NOT NULL,
  previous_person_id uuid NOT NULL,
  new_person_id uuid NOT NULL,
  decision_id uuid NOT NULL REFERENCES identity_decisions (decision_id),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (source_sha256, occurrence_id)
    REFERENCES catalog_players (source_sha256, id) ON DELETE CASCADE,
  CHECK (previous_person_id <> new_person_id)
);

CREATE INDEX identity_assignment_history_occurrence_idx
  ON identity_assignment_history (source_sha256, occurrence_id, changed_at, history_id);

GRANT SELECT ON identity_occurrence_assignments,
  identity_candidate_pairs,
  identity_decisions,
  identity_assignment_history TO futebas_app;

COMMENT ON TABLE identity_occurrence_assignments IS
  'Projeção de identidade por versão do catálogo. occurrence_id e vínculo no catálogo permanecem imutáveis.';
COMMENT ON COLUMN identity_occurrence_assignments.original_person_id IS
  'Identidade inicial determinística e exclusiva da ocorrência; person_id pode mudar por decisão auditada.';
COMMENT ON TABLE identity_candidate_pairs IS
  'Pares candidatos gerados por nome normalizado. Sinais são pistas de revisão, não confirmação de identidade.';
COMMENT ON TABLE identity_decisions IS
  'Histórico append-only de decisões manuais; correções criam nova revisão e apontam para a anterior.';
COMMENT ON TABLE identity_assignment_history IS
  'Histórico de alterações da projeção occurrence_id -> person_id, ligadas à decisão que as causou.';
