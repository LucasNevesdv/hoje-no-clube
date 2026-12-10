import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type {
  CandidateFilters,
  CatalogIdentitySnapshot,
  IdentityCandidateDraft,
  IdentityOccurrence,
  RecordIdentityDecisionInput
} from "../../domain/model.js";
import type {
  IdentityCandidatePage,
  IdentityCandidateSummary,
  IdentityDecisionResult,
  IdentityReconciliationStore,
  ReconciledIdentityResult
} from "../../application/ports.js";

interface PlayerRow {
  occurrence_id: string;
  name: string;
  country_id: string | null;
  division_id: string | null;
  club_id: string | null;
  previous_club_id: string | null;
  is_free: boolean;
  birth_date: Date | string | null;
  base_age_2026: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  primary_position: string;
  secondary_positions: string[];
  data_origin: Record<string, unknown>;
  extra_fields: Record<string, unknown>;
}

interface CandidateRow {
  candidate_id: string;
  normalized_name: string | null;
  candidate_sources: string[];
  signals: Record<string, unknown>;
  left_occurrence: IdentityOccurrence;
  right_occurrence: IdentityOccurrence;
  latest_decision: Record<string, unknown> | null;
  total?: string;
  source_sha256: string;
}

interface AssignmentRow {
  occurrence_id: string;
  original_person_id: string;
  person_id: string;
}

function isoDate(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

function mapPlayer(row: PlayerRow): IdentityOccurrence {
  return {
    occurrenceId: row.occurrence_id,
    name: row.name,
    countryId: row.country_id,
    divisionId: row.division_id,
    clubId: row.club_id,
    previousClubId: row.previous_club_id,
    isFree: row.is_free,
    birthDate: isoDate(row.birth_date),
    baseAge2026: row.base_age_2026,
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    primaryPosition: row.primary_position,
    secondaryPositions: row.secondary_positions,
    dataOrigin: row.data_origin ?? {},
    extraFields: row.extra_fields ?? {}
  };
}

function mapCandidate(row: CandidateRow): IdentityCandidateSummary {
  return {
    candidateId: row.candidate_id,
    normalizedName: row.normalized_name,
    matchingReasons: row.candidate_sources,
    signals: row.signals,
    left: row.left_occurrence,
    right: row.right_occurrence,
    latestDecision: row.latest_decision
  };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function candidateId(sourceSha256: string, left: string, right: string): string {
  return createHash("sha256")
    .update(`${sourceSha256}\u0000${left}\u0000${right}`)
    .digest("hex");
}

class UnionFind {
  private readonly parent = new Map<string, string>();

  add(value: string): void {
    if (!this.parent.has(value)) this.parent.set(value, value);
  }

  find(value: string): string {
    const parent = this.parent.get(value);
    if (!parent) throw new Error(`Ocorrência sem identidade inicial: ${value}`);
    if (parent === value) return value;
    const root = this.find(parent);
    this.parent.set(value, root);
    return root;
  }

  union(left: string, right: string): void {
    const leftRoot = this.find(left);
    const rightRoot = this.find(right);
    if (leftRoot === rightRoot) return;
    if (leftRoot.localeCompare(rightRoot) <= 0) this.parent.set(rightRoot, leftRoot);
    else this.parent.set(leftRoot, rightRoot);
  }
}

const candidateSelect = `
  SELECT cp.candidate_id, cp.normalized_name, cp.candidate_sources, cp.signals, v.source_sha256,
    jsonb_build_object(
      'occurrenceId', lp.id, 'name', lp.name, 'countryId', lc.country_id,
      'divisionId', lc.division_id, 'clubId', lp.club_id,
      'previousClubId', lp.previous_club_id, 'isFree', lp.is_free,
      'birthDate', lp.birth_date, 'baseAge2026', lp.base_age_2026,
      'heightCm', lp.height_cm, 'weightKg', lp.weight_kg,
      'primaryPosition', lp.primary_position, 'secondaryPositions', lp.secondary_positions,
      'dataOrigin', lp.data_origin, 'extraFields', lp.extra_fields
    ) AS left_occurrence,
    jsonb_build_object(
      'occurrenceId', rp.id, 'name', rp.name, 'countryId', rc.country_id,
      'divisionId', rc.division_id, 'clubId', rp.club_id,
      'previousClubId', rp.previous_club_id, 'isFree', rp.is_free,
      'birthDate', rp.birth_date, 'baseAge2026', rp.base_age_2026,
      'heightCm', rp.height_cm, 'weightKg', rp.weight_kg,
      'primaryPosition', rp.primary_position, 'secondaryPositions', rp.secondary_positions,
      'dataOrigin', rp.data_origin, 'extraFields', rp.extra_fields
    ) AS right_occurrence,
    CASE WHEN latest.decision_id IS NULL THEN NULL ELSE
      jsonb_build_object(
        'decisionId', latest.decision_id, 'revision', latest.revision,
        'decision', latest.decision_type, 'justification', latest.justification,
        'evidence', latest.evidence, 'incorrectOccurrenceId', latest.incorrect_occurrence_id,
        'validLinkOccurrenceId', latest.valid_link_occurrence_id,
        'validLinkClubId', latest.valid_link_club_id,
        'linkReference', latest.link_reference, 'recordedAt', latest.recorded_at
      ) END AS latest_decision
  FROM identity_candidate_pairs cp
  JOIN catalog_import_versions v
    ON v.source_sha256 = cp.source_sha256 AND v.status = 'complete' AND v.is_active
  JOIN catalog_players lp
    ON lp.source_sha256 = cp.source_sha256 AND lp.id = cp.left_occurrence_id
  JOIN catalog_players rp
    ON rp.source_sha256 = cp.source_sha256 AND rp.id = cp.right_occurrence_id
  LEFT JOIN catalog_clubs lc
    ON lc.source_sha256 = lp.source_sha256 AND lc.id = COALESCE(lp.club_id, lp.previous_club_id)
  LEFT JOIN catalog_clubs rc
    ON rc.source_sha256 = rp.source_sha256 AND rc.id = COALESCE(rp.club_id, rp.previous_club_id)
  LEFT JOIN LATERAL (
    SELECT d.* FROM identity_decisions d
    WHERE d.source_sha256 = cp.source_sha256 AND d.candidate_id = cp.candidate_id
    ORDER BY d.revision DESC LIMIT 1
  ) latest ON true`;

export class PostgresIdentityReconciliationStore implements IdentityReconciliationStore {
  constructor(private readonly pool: Pool) {}

  async loadActiveOccurrences(): Promise<{
    snapshot: CatalogIdentitySnapshot;
    occurrences: IdentityOccurrence[];
  }> {
    const active = await this.pool.query<{
      source_sha256: string;
      source_file: string;
      player_occurrences: string;
    }>(
      `SELECT v.source_sha256, v.source_file,
         (SELECT count(*) FROM catalog_players p WHERE p.source_sha256 = v.source_sha256) AS player_occurrences
       FROM catalog_import_versions v
       WHERE v.status = 'complete' AND v.is_active`
    );
    const version = active.rows[0];
    if (!version) throw new Error("Não há catálogo completo ativo para reconciliar.");
    const players = await this.pool.query<PlayerRow>(
      `SELECT p.id AS occurrence_id, p.name,
         origin.country_id, origin.division_id, p.club_id, p.previous_club_id,
         p.is_free, p.birth_date, p.base_age_2026, p.height_cm, p.weight_kg,
         p.primary_position, p.secondary_positions, p.data_origin, p.extra_fields
       FROM catalog_players p
       LEFT JOIN catalog_clubs origin
         ON origin.source_sha256 = p.source_sha256
        AND origin.id = COALESCE(p.club_id, p.previous_club_id)
       WHERE p.source_sha256 = $1
       ORDER BY p.id`,
      [version.source_sha256]
    );
    return {
      snapshot: {
        sourceSha256: version.source_sha256,
        sourceFile: version.source_file,
        occurrenceCount: Number(version.player_occurrences)
      },
      occurrences: players.rows.map(mapPlayer)
    };
  }

  async initializeAssignments(sourceSha256: string): Promise<number> {
    const result = await this.pool.query(
      `INSERT INTO identity_occurrence_assignments
        (source_sha256, occurrence_id, original_person_id, person_id)
       SELECT p.source_sha256, p.id,
         md5(p.source_sha256 || ':' || p.id)::uuid,
         md5(p.source_sha256 || ':' || p.id)::uuid
       FROM catalog_players p
       WHERE p.source_sha256 = $1
       ON CONFLICT (source_sha256, occurrence_id) DO NOTHING`,
      [sourceSha256]
    );
    return result.rowCount ?? 0;
  }

  async upsertCandidates(
    sourceSha256: string,
    candidates: IdentityCandidateDraft[]
  ): Promise<number> {
    let stored = 0;
    const batchSize = 500;
    for (let start = 0; start < candidates.length; start += batchSize) {
      const batch = candidates.slice(start, start + batchSize).map((candidate) => {
        const left = candidate.leftOccurrenceId < candidate.rightOccurrenceId
          ? candidate.leftOccurrenceId
          : candidate.rightOccurrenceId;
        const right = candidate.leftOccurrenceId < candidate.rightOccurrenceId
          ? candidate.rightOccurrenceId
          : candidate.leftOccurrenceId;
        return {
          source_sha256: sourceSha256,
          candidate_id: candidateId(sourceSha256, left, right),
          left_occurrence_id: left,
          right_occurrence_id: right,
          normalized_name: candidate.normalizedName,
          candidate_sources: candidate.candidateSources,
          signals: candidate.signals
        };
      });
      const result = await this.pool.query(
        `INSERT INTO identity_candidate_pairs
          (source_sha256, candidate_id, left_occurrence_id, right_occurrence_id, normalized_name, candidate_sources, signals)
         SELECT source_sha256, candidate_id, left_occurrence_id, right_occurrence_id,
           normalized_name, candidate_sources, signals
         FROM jsonb_to_recordset($1::jsonb) AS item(
           source_sha256 text, candidate_id text, left_occurrence_id text, right_occurrence_id text,
           normalized_name text, candidate_sources text[], signals jsonb)
         ON CONFLICT (source_sha256, left_occurrence_id, right_occurrence_id)
         DO UPDATE SET normalized_name = EXCLUDED.normalized_name,
           candidate_sources = EXCLUDED.candidate_sources,
           signals = EXCLUDED.signals, last_detected_at = clock_timestamp()`,
        [JSON.stringify(batch)]
      );
      stored += result.rowCount ?? 0;
    }
    return stored;
  }

  async listCandidates(filters: CandidateFilters): Promise<IdentityCandidatePage> {
    return this.queryCandidatePage(filters);
  }

  async getCandidate(candidateIdValue: string): Promise<IdentityCandidateSummary | null> {
    const result = await this.pool.query<CandidateRow>(
      `${candidateSelect}
       WHERE cp.candidate_id = $1
       LIMIT 1`,
      [candidateIdValue]
    );
    return result.rows[0] ? mapCandidate(result.rows[0]) : null;
  }

  async recordDecision(input: RecordIdentityDecisionInput): Promise<IdentityDecisionResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const candidate = await client.query<{
        source_sha256: string;
        left_occurrence_id: string;
        right_occurrence_id: string;
      }>(
        `SELECT cp.source_sha256, cp.left_occurrence_id, cp.right_occurrence_id
         FROM identity_candidate_pairs cp
         JOIN catalog_import_versions v
           ON v.source_sha256 = cp.source_sha256 AND v.status = 'complete' AND v.is_active
         WHERE cp.candidate_id = $1
         FOR UPDATE OF cp`,
        [input.candidateId]
      );
      const pair = candidate.rows[0];
      if (!pair) throw new Error("O caso não existe na versão ativa do catálogo; gere candidatos primeiro.");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `identity-reconciliation:${pair.source_sha256}:${input.candidateId}`
      ]);
      const latestResult = await client.query<{
        decision_id: string;
        revision: number;
        payload_hash: string;
        decision_type: string;
      }>(
        `SELECT decision_id, revision, payload_hash, decision_type FROM identity_decisions
         WHERE source_sha256 = $1 AND candidate_id = $2
         ORDER BY revision DESC LIMIT 1`,
        [pair.source_sha256, input.candidateId]
      );
      const latest = latestResult.rows[0];
      const payloadHash = createHash("sha256").update(stableJson(input)).digest("hex");
      if (latest?.payload_hash === payloadHash) {
        await client.query("COMMIT");
        return {
          decisionId: latest.decision_id,
          revision: latest.revision,
          decision: input.decision,
          alreadyApplied: true
        };
      }

      const pairAssignments = await client.query<AssignmentRow>(
        `SELECT occurrence_id, original_person_id, person_id
         FROM identity_occurrence_assignments
         WHERE source_sha256 = $1 AND occurrence_id = ANY($2::text[])
         FOR UPDATE`,
        [pair.source_sha256, [pair.left_occurrence_id, pair.right_occurrence_id]]
      );
      if (pairAssignments.rows.length !== 2) {
        throw new Error("Identidades iniciais ausentes; gere candidatos para inicializar as ocorrências.");
      }
      const personIds = [...new Set(pairAssignments.rows.map((row) => row.person_id))];
      if (
        input.decision === "different_people" &&
        pairAssignments.rows[0]?.person_id === pairAssignments.rows[1]?.person_id
      ) {
        const otherEdges = await client.query<{
          left_occurrence_id: string;
          right_occurrence_id: string;
        }>(
          `SELECT cp.left_occurrence_id, cp.right_occurrence_id
           FROM identity_candidate_pairs cp
           JOIN (
             SELECT DISTINCT ON (candidate_id) source_sha256, candidate_id, decision_type
             FROM identity_decisions WHERE source_sha256 = $1
             ORDER BY candidate_id, revision DESC
           ) latest ON latest.source_sha256 = cp.source_sha256 AND latest.candidate_id = cp.candidate_id
           WHERE cp.source_sha256 = $1 AND latest.decision_type = 'same_person'
             AND cp.candidate_id <> $2`,
          [pair.source_sha256, input.candidateId]
        );
        const connections = new UnionFind();
        connections.add(pair.left_occurrence_id);
        connections.add(pair.right_occurrence_id);
        for (const edge of otherEdges.rows) {
          connections.add(edge.left_occurrence_id);
          connections.add(edge.right_occurrence_id);
          connections.union(edge.left_occurrence_id, edge.right_occurrence_id);
        }
        if (connections.find(pair.left_occurrence_id) === connections.find(pair.right_occurrence_id)) {
          throw new Error("Outra decisão ainda conecta estas ocorrências. Corrija primeiro a decisão que as conecta.");
        }
      }

      if (input.incorrectOccurrenceId && ![
        pair.left_occurrence_id,
        pair.right_occurrence_id
      ].includes(input.incorrectOccurrenceId)) {
        throw new Error("A ocorrência indicada não pertence a este caso.");
      }

      if (input.decision === "same_person") {
        const groupLinks = await client.query<{ occurrence_id: string; club_id: string | null }>(
          `SELECT a.occurrence_id,
             CASE WHEN p.is_free THEN NULL ELSE p.club_id END AS club_id
           FROM identity_occurrence_assignments a
           JOIN catalog_players p
             ON p.source_sha256 = a.source_sha256 AND p.id = a.occurrence_id
           WHERE a.source_sha256 = $1 AND a.person_id = ANY($2::uuid[])`,
          [pair.source_sha256, personIds]
        );
        const distinctLinks = new Set(groupLinks.rows.map((row) => row.club_id ?? "<livre>"));
        if (distinctLinks.size > 1 && !input.validLinkOccurrenceId) {
          throw new Error("As pessoas candidatas têm vínculos distintos. Informe explicitamente o occurrence_id válido e a referência temporal do catálogo.");
        }
        if (input.validLinkOccurrenceId) {
          const selected = groupLinks.rows.find(
            (row) => row.occurrence_id === input.validLinkOccurrenceId
          );
          if (!selected) {
            throw new Error("O vínculo selecionado precisa pertencer a uma das identidades que serão reconciliadas.");
          }
        }
      }

      let validLinkClubId: string | null = null;
      if (input.validLinkOccurrenceId) {
        const link = await client.query<{ club_id: string | null; person_id: string }>(
          `SELECT p.club_id, a.person_id
           FROM catalog_players p
           JOIN identity_occurrence_assignments a
             ON a.source_sha256 = p.source_sha256 AND a.occurrence_id = p.id
           WHERE p.source_sha256 = $1 AND p.id = $2`,
          [pair.source_sha256, input.validLinkOccurrenceId]
        );
        const selected = link.rows[0];
        if (!selected || !personIds.includes(selected.person_id)) {
          throw new Error("O vínculo selecionado não pertence à identidade reconciliada neste caso.");
        }
        validLinkClubId = selected.club_id;
      }

      const decisionId = randomUUID();
      const revision = (latest?.revision ?? 0) + 1;
      const evidence = JSON.stringify(input.evidence);
      await client.query(
        `INSERT INTO identity_decisions
          (decision_id, source_sha256, candidate_id, revision, decision_type, justification,
           evidence, payload_hash, incorrect_occurrence_id, valid_link_occurrence_id,
           valid_link_club_id, link_reference, supersedes_decision_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13)`,
        [
          decisionId,
          pair.source_sha256,
          input.candidateId,
          revision,
          input.decision,
          input.justification.trim(),
          evidence,
          payloadHash,
          input.incorrectOccurrenceId ?? null,
          input.validLinkOccurrenceId ?? null,
          validLinkClubId,
          input.linkReference?.trim() ?? null,
          latest?.decision_id ?? null
        ]
      );

      if (input.decision === "same_person" || latest?.decision_type === "same_person") {
        await this.rebuildAssignments(client, pair.source_sha256, decisionId);
      }
      await client.query("COMMIT");
      return { decisionId, revision, decision: input.decision, alreadyApplied: false };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // The connection may already be outside a transaction.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async getResult(occurrenceId: string): Promise<ReconciledIdentityResult | null> {
    const assignment = await this.pool.query<{
      source_sha256: string;
      person_id: string;
    }>(
      `SELECT a.source_sha256, a.person_id
       FROM identity_occurrence_assignments a
       JOIN catalog_import_versions v
         ON v.source_sha256 = a.source_sha256 AND v.status = 'complete' AND v.is_active
       WHERE a.occurrence_id = $1
       LIMIT 1`,
      [occurrenceId]
    );
    const target = assignment.rows[0];
    if (!target) return null;
    const occurrences = await this.pool.query<{
      occurrence: IdentityOccurrence;
      person_id: string;
      source_link: Record<string, unknown>;
    }>(
      `SELECT
         jsonb_build_object(
           'occurrenceId', p.id, 'name', p.name, 'countryId', c.country_id,
           'divisionId', c.division_id, 'clubId', p.club_id,
           'previousClubId', p.previous_club_id, 'isFree', p.is_free,
           'birthDate', p.birth_date, 'baseAge2026', p.base_age_2026,
           'heightCm', p.height_cm, 'weightKg', p.weight_kg,
           'primaryPosition', p.primary_position, 'secondaryPositions', p.secondary_positions,
           'dataOrigin', p.data_origin, 'extraFields', p.extra_fields
         ) AS occurrence,
         a.person_id,
         jsonb_build_object(
           'clubId', p.club_id, 'previousClubId', p.previous_club_id,
           'isFree', p.is_free, 'countryId', c.country_id, 'divisionId', c.division_id
         ) AS source_link
       FROM identity_occurrence_assignments a
       JOIN catalog_players p ON p.source_sha256 = a.source_sha256 AND p.id = a.occurrence_id
       LEFT JOIN catalog_clubs c
         ON c.source_sha256 = p.source_sha256 AND c.id = COALESCE(p.club_id, p.previous_club_id)
       WHERE a.source_sha256 = $1 AND a.person_id = $2
       ORDER BY a.occurrence_id`,
      [target.source_sha256, target.person_id]
    );
    const pairRows = await this.pool.query<{
      latest_decision: Record<string, unknown> | null;
    }>(
      `SELECT DISTINCT ON (d.candidate_id)
         jsonb_build_object(
           'candidateId', d.candidate_id, 'decisionId', d.decision_id,
           'revision', d.revision, 'decision', d.decision_type,
           'justification', d.justification, 'evidence', d.evidence,
           'validLinkOccurrenceId', d.valid_link_occurrence_id,
           'validLinkClubId', d.valid_link_club_id, 'linkReference', d.link_reference,
           'recordedAt', d.recorded_at
         ) AS latest_decision
       FROM identity_candidate_pairs cp
       JOIN identity_decisions d
         ON d.source_sha256 = cp.source_sha256 AND d.candidate_id = cp.candidate_id
       WHERE cp.source_sha256 = $1
         AND (cp.left_occurrence_id IN (
           SELECT occurrence_id FROM identity_occurrence_assignments
           WHERE source_sha256 = $1 AND person_id = $2
         ) OR cp.right_occurrence_id IN (
           SELECT occurrence_id FROM identity_occurrence_assignments
           WHERE source_sha256 = $1 AND person_id = $2
         ))
       ORDER BY d.candidate_id, d.revision DESC`,
      [target.source_sha256, target.person_id]
    );
    const latestDecisions = pairRows.rows.map((row) => row.latest_decision).filter(
      (decision): decision is Record<string, unknown> => decision !== null
    );
    return {
      sourceSha256: target.source_sha256,
      personId: target.person_id,
      occurrences: occurrences.rows.map((row) => ({
        ...row.occurrence,
        personId: row.person_id,
        sourceLink: row.source_link
      })),
      linkResolutions: latestDecisions.filter(
        (decision) => decision.decision === "same_person" && decision.validLinkOccurrenceId
      ),
      latestDecisions
    };
  }

  async listDecisionHistory(candidateIdValue: string): Promise<Array<Record<string, unknown>>> {
    const active = await this.activeSourceSha256();
    if (!active) return [];
    const result = await this.pool.query<Record<string, unknown>>(
      `SELECT decision_id AS "decisionId", candidate_id AS "candidateId", revision,
         decision_type AS decision, justification, evidence,
         incorrect_occurrence_id AS "incorrectOccurrenceId",
         valid_link_occurrence_id AS "validLinkOccurrenceId",
         valid_link_club_id AS "validLinkClubId", link_reference AS "linkReference",
         supersedes_decision_id AS "supersedesDecisionId", recorded_at AS "recordedAt"
       FROM identity_decisions
       WHERE source_sha256 = $1 AND candidate_id = $2
       ORDER BY revision`,
      [active, candidateIdValue]
    );
    return result.rows;
  }

  private async queryCandidatePage(
    filters: CandidateFilters,
    candidateIdValue?: string
  ): Promise<IdentityCandidatePage> {
    const active = await this.activeSourceSha256();
    if (!active) {
      return { items: [], page: filters.page, pageSize: filters.pageSize, total: 0, sourceSha256: "" };
    }
    const values: unknown[] = [active];
    const clauses = ["cp.source_sha256 = $1"];
    const add = (sql: (placeholder: string) => string, value: unknown): void => {
      values.push(value);
      clauses.push(sql(`$${values.length}`));
    };
    if (filters.countryId) {
      add((p) => `(lc.country_id = ${p} OR rc.country_id = ${p})`, filters.countryId);
    }
    if (filters.clubId) {
      add((p) => `(COALESCE(lp.club_id, lp.previous_club_id) = ${p} OR COALESCE(rp.club_id, rp.previous_club_id) = ${p})`, filters.clubId);
    }
    if (candidateIdValue) add((p) => `cp.candidate_id = ${p}`, candidateIdValue);
    const latestFilter = filters.status;
    if (latestFilter === "undecided") {
      clauses.push("(latest.decision_id IS NULL OR latest.decision_type = 'pending_evidence')");
    } else if (latestFilter) {
      add((p) => `latest.decision_type = ${p}`, latestFilter);
    }
    const where = clauses.join(" AND ");
    const from = `${candidateSelect}
      WHERE ${where}`;
    const countValues = [...values];
    const count = await this.pool.query<{ total: string }>(
      `SELECT count(*) AS total FROM (${from}) candidate_rows`,
      countValues
    );
    const offset = (filters.page - 1) * filters.pageSize;
    const pageValues = [...values, filters.pageSize, offset];
    const rows = await this.pool.query<CandidateRow>(
      `${from}
       ORDER BY cp.normalized_name NULLS LAST, cp.left_occurrence_id, cp.right_occurrence_id
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues
    );
    return {
      items: rows.rows.map(mapCandidate),
      page: filters.page,
      pageSize: filters.pageSize,
      total: Number(count.rows[0]?.total ?? 0),
      sourceSha256: active
    };
  }

  private async activeSourceSha256(): Promise<string | null> {
    const result = await this.pool.query<{ source_sha256: string }>(
      `SELECT source_sha256 FROM catalog_import_versions
       WHERE status = 'complete' AND is_active LIMIT 1`
    );
    return result.rows[0]?.source_sha256 ?? null;
  }

  private async rebuildAssignments(
    client: PoolClient,
    sourceSha256: string,
    decisionId: string
  ): Promise<void> {
    const [assignments, decisions] = await Promise.all([
      client.query<AssignmentRow>(
        `SELECT occurrence_id, original_person_id, person_id
         FROM identity_occurrence_assignments WHERE source_sha256 = $1
         ORDER BY occurrence_id FOR UPDATE`,
        [sourceSha256]
      ),
      client.query<{ left_occurrence_id: string; right_occurrence_id: string }>(
        `SELECT cp.left_occurrence_id, cp.right_occurrence_id
         FROM identity_candidate_pairs cp
         JOIN (
           SELECT DISTINCT ON (candidate_id) source_sha256, candidate_id, decision_type
           FROM identity_decisions WHERE source_sha256 = $1
           ORDER BY candidate_id, revision DESC
         ) latest ON latest.source_sha256 = cp.source_sha256 AND latest.candidate_id = cp.candidate_id
         WHERE cp.source_sha256 = $1 AND latest.decision_type = 'same_person'`,
        [sourceSha256]
      )
    ]);
    const groups = new UnionFind();
    const baseline = new Map<string, string>();
    for (const row of assignments.rows) {
      groups.add(row.occurrence_id);
      baseline.set(row.occurrence_id, row.original_person_id);
    }
    for (const edge of decisions.rows) groups.union(edge.left_occurrence_id, edge.right_occurrence_id);
    const changes = assignments.rows.flatMap((row) => {
      const root = groups.find(row.occurrence_id);
      const personId = baseline.get(root);
      if (!personId || personId === row.person_id) return [];
      return [{
        history_id: randomUUID(),
        source_sha256: sourceSha256,
        occurrence_id: row.occurrence_id,
        previous_person_id: row.person_id,
        new_person_id: personId,
        decision_id: decisionId
      }];
    });
    if (changes.length === 0) return;
    const serialized = JSON.stringify(changes);
    await client.query(
      `INSERT INTO identity_assignment_history
        (history_id, source_sha256, occurrence_id, previous_person_id, new_person_id, decision_id)
       SELECT history_id, source_sha256, occurrence_id, previous_person_id, new_person_id, decision_id
       FROM jsonb_to_recordset($1::jsonb) AS item(
         history_id uuid, source_sha256 text, occurrence_id text,
         previous_person_id uuid, new_person_id uuid, decision_id uuid)`,
      [serialized]
    );
    await client.query(
      `UPDATE identity_occurrence_assignments a
       SET person_id = changes.new_person_id, updated_at = clock_timestamp()
       FROM jsonb_to_recordset($1::jsonb) AS changes(occurrence_id text, new_person_id uuid)
       WHERE a.source_sha256 = $2 AND a.occurrence_id = changes.occurrence_id`,
      [JSON.stringify(changes.map(({ occurrence_id, new_person_id }) => ({ occurrence_id, new_person_id }))), sourceSha256]
    );
  }
}
