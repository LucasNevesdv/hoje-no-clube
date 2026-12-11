import type { Pool, PoolClient } from "pg";
import { normalizeCompetitionSeason } from "../../domain/calendar-season.js";
import type {
  CatalogCounts,
  CatalogDocument,
  CatalogImportMetadata,
  SourceObject
} from "../../domain/model.js";
import type {
  CatalogImportStore,
  CatalogQueryStore
} from "../../application/ports.js";

const IMPORT_LOCK = "futebas:catalog-import:v1";

function record(value: unknown): SourceObject {
  return value as SourceObject;
}

function extraFields(
  source: SourceObject,
  normalized: readonly string[]
): SourceObject {
  const excluded = new Set(normalized);
  return Object.fromEntries(
    Object.entries(source).filter(([key]) => !excluded.has(key))
  );
}

function countFromRow(value: unknown): number {
  return Number(value);
}

function sameCounts(expected: CatalogCounts, actual: CatalogCounts): boolean {
  return Object.keys(expected).every((key) => {
    const countKey = key as keyof CatalogCounts;
    return expected[countKey] === actual[countKey];
  });
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 2000) : "Erro não identificado.";
}

export class PostgresCatalogStore implements CatalogImportStore, CatalogQueryStore {
  private importClient: PoolClient | null = null;
  private lockedHash: string | null = null;

  constructor(
    private readonly importPool: Pool,
    private readonly queryPool: Pool = importPool,
    private readonly activateOnPublish = true
  ) {}

  async beginImport(metadata: CatalogImportMetadata): Promise<boolean> {
    if (this.importClient !== null) {
      throw new Error("Este armazenamento já mantém outra importação aberta.");
    }
    const client = await this.importPool.connect();
    try {
      await client.query("SELECT pg_advisory_lock(hashtext($1))", [IMPORT_LOCK]);
      const existing = await client.query<{
        source_bytes: string;
        format: string;
        status: string;
        expected_counts: CatalogCounts;
      }>(
        "SELECT source_bytes, format, status, expected_counts FROM catalog_import_versions WHERE source_sha256 = $1",
        [metadata.sourceSha256]
      );
      const prior = existing.rows[0];
      if (prior) {
        if (
          Number(prior.source_bytes) !== metadata.sourceBytes ||
          prior.format !== metadata.format ||
          !sameCounts(prior.expected_counts, metadata.counts)
        ) {
          throw new Error("O hash já registrado possui metadados de importação divergentes.");
        }
        if (prior.status === "complete") {
          await this.unlockAndRelease(client);
          return true;
        }
      }

      await client.query("BEGIN");
      await client.query(
        `INSERT INTO catalog_import_versions
          (source_sha256, source_file, source_bytes, format, status, is_active, expected_counts, imported_counts, failure_detail, started_at, completed_at)
         VALUES ($1, $2, $3, $4, 'importing', false, $5::jsonb, NULL, NULL, clock_timestamp(), NULL)
         ON CONFLICT (source_sha256) DO UPDATE SET
           source_file = EXCLUDED.source_file,
           status = 'importing',
           is_active = false,
           expected_counts = EXCLUDED.expected_counts,
           imported_counts = NULL,
           failure_detail = NULL,
           started_at = clock_timestamp(),
           completed_at = NULL`,
        [
          metadata.sourceSha256,
          metadata.sourceFile,
          metadata.sourceBytes,
          metadata.format,
          JSON.stringify(metadata.counts)
        ]
      );
      await client.query("COMMIT");
      this.importClient = client;
      this.lockedHash = metadata.sourceSha256;
      return false;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // A failed BEGIN or COMMIT has no active transaction to roll back.
      }
      await this.unlockAndRelease(client);
      throw error;
    }
  }

  async writeCatalog(
    metadata: CatalogImportMetadata,
    document: CatalogDocument
  ): Promise<void> {
    const client = this.requiredClient(metadata.sourceSha256);
    const version = metadata.sourceSha256;
    const rootRows = Object.entries(document)
      .filter(([key]) => !["formato", "paises", "jogadores_livres"].includes(key))
      .map(([dataKey, dataValue]) => ({ source_sha256: version, data_key: dataKey, data_value: dataValue }));
    await this.writeBatches(
      client,
      `INSERT INTO catalog_root_data (source_sha256, data_key, data_value)
       SELECT source_sha256, data_key, data_value FROM jsonb_to_recordset($1::jsonb)
         AS item(source_sha256 text, data_key text, data_value jsonb)
       ON CONFLICT (source_sha256, data_key) DO UPDATE SET data_value = EXCLUDED.data_value`,
      rootRows,
      100,
      "parâmetro de catálogo"
    );

    const countryRows = document.paises.map((value) => {
      const country = record(value);
      return {
        source_sha256: version,
        id: country.id,
        name: country.pais,
        source_season: country.temporada_origem,
        source_file: country.arquivo_origem,
        economic_parameters: country.parametros_economicos,
        extra_fields: extraFields(country, [
          "id", "pais", "temporada_origem", "arquivo_origem", "parametros_economicos", "divisoes"
        ])
      };
    });
    await this.writeBatches(
      client,
      `INSERT INTO catalog_countries
        (source_sha256, id, name, source_season, source_file, economic_parameters, extra_fields)
       SELECT source_sha256, id, name, source_season, source_file, economic_parameters, extra_fields
       FROM jsonb_to_recordset($1::jsonb) AS item(
         source_sha256 text, id text, name text, source_season jsonb, source_file text,
         economic_parameters jsonb, extra_fields jsonb)
       ON CONFLICT (source_sha256, id) DO UPDATE SET
         name = EXCLUDED.name, source_season = EXCLUDED.source_season,
         source_file = EXCLUDED.source_file, economic_parameters = EXCLUDED.economic_parameters,
         extra_fields = EXCLUDED.extra_fields`,
      countryRows,
      100,
      "país"
    );

    const divisionRows: SourceObject[] = [];
    for (const countryValue of document.paises) {
      const country = record(countryValue);
      for (const [sourceOrder, divisionValue] of (
        country.divisoes as unknown[]
      ).entries()) {
        const division = record(divisionValue);
        divisionRows.push({
          source_sha256: version,
          id: division.id,
          country_id: country.id,
          name: division.nome,
          competition_season: division.temporada_competicao,
          pyramid_level: division.nivel_piramide,
          source_order: sourceOrder,
          competition_financial_parameters: division.parametros_financeiros_competicoes,
          extra_fields: extraFields(division, [
            "id", "nome", "temporada_competicao", "nivel_piramide",
            "parametros_financeiros_competicoes", "clubes"
          ])
        });
      }
    }
    await this.writeBatches(
      client,
      `INSERT INTO catalog_divisions
        (source_sha256, id, country_id, name, competition_season, pyramid_level, source_order, competition_financial_parameters, extra_fields)
       SELECT source_sha256, id, country_id, name, competition_season, pyramid_level, source_order,
         competition_financial_parameters, extra_fields
       FROM jsonb_to_recordset($1::jsonb) AS item(
         source_sha256 text, id text, country_id text, name text, competition_season jsonb,
         pyramid_level integer, source_order integer, competition_financial_parameters jsonb, extra_fields jsonb)
       ON CONFLICT (source_sha256, id) DO UPDATE SET
         country_id = EXCLUDED.country_id, name = EXCLUDED.name,
         competition_season = EXCLUDED.competition_season, pyramid_level = EXCLUDED.pyramid_level,
         source_order = EXCLUDED.source_order,
         competition_financial_parameters = EXCLUDED.competition_financial_parameters,
         extra_fields = EXCLUDED.extra_fields`,
      divisionRows,
      250,
      "divisão"
    );

    const clubRows: SourceObject[] = [];
    const stadiumRows: SourceObject[] = [];
    const coachRows: SourceObject[] = [];
    const linkedPlayers: SourceObject[] = [];
    for (const countryValue of document.paises) {
      const country = record(countryValue);
      for (const divisionValue of country.divisoes as unknown[]) {
        const division = record(divisionValue);
        for (const [sourceOrder, clubValue] of (
          division.clubes as unknown[]
        ).entries()) {
          const club = record(clubValue);
          const clubId = club.id as string;
          const stadium = record(club.estadio);
          const coach = record(club.perfil_treinador);
          clubRows.push({
            source_sha256: version,
            id: club.id,
            country_id: club.pais_id,
            division_id: club.divisao_id,
            name: club.clube,
            source_order: sourceOrder,
            reputation: club.reputacao,
            top18_roster_strength: club.forca_elenco_top18,
            financial_data: club.financeiro,
            initial_academy_data: club.base_inicial,
            extra_fields: extraFields(club, [
              "id", "pais_id", "divisao_id", "clube", "reputacao", "forca_elenco_top18",
              "financeiro", "base_inicial", "estadio", "perfil_treinador", "jogadores"
            ])
          });
          stadiumRows.push({
            source_sha256: version,
            club_id: clubId,
            source_id: stadium.id,
            name: stadium.nome,
            estimated_capacity: stadium.capacidade_estimada,
            comfort: stadium.conforto,
            estimated_base_occupancy: stadium.ocupacao_base_estimada,
            base_ticket_price: stadium.preco_ingresso_base,
            ticket_prices_by_category: stadium.ingressos_por_categoria,
            improvement_parameters: stadium.melhorias,
            extra_fields: extraFields(stadium, [
              "id", "nome", "capacidade_estimada", "conforto", "ocupacao_base_estimada",
              "preco_ingresso_base", "ingressos_por_categoria", "melhorias"
            ])
          });
          coachRows.push({
            source_sha256: version,
            id: coach.id,
            club_id: clubId,
            name: coach.nome,
            overall: coach.overall,
            stars: coach.estrelas,
            preferred_style: coach.estilo_preferido,
            preferred_formation: coach.formacao_preferida,
            style_mastery: coach.dominio_estilos,
            attributes: coach.atributos,
            monthly_salary: coach.salario_mensal,
            profile_origin: coach.origem_perfil,
            extra_fields: extraFields(coach, [
              "id", "nome", "overall", "estrelas", "estilo_preferido", "formacao_preferida",
              "dominio_estilos", "atributos", "salario_mensal", "origem_perfil"
            ])
          });
          linkedPlayers.push(...(club.jogadores as SourceObject[]));
        }
      }
    }

    await this.writeClubRows(client, clubRows);
    await this.writeStadiumRows(client, stadiumRows);
    await this.writeCoachRows(client, coachRows);

    const allPlayers = [
      ...linkedPlayers.map((source) => ({ source, isFree: false })),
      ...(document.jogadores_livres as SourceObject[]).map((source) => ({
        source,
        isFree: true
      }))
    ];
    const playerRows: SourceObject[] = [];
    const positionRows: SourceObject[] = [];
    for (const { source, isFree } of allPlayers) {
      const player = record(source);
      const playerId = player.id as string;
      const secondaryPositions = player.posicoes_secundarias as string[];
      playerRows.push({
        source_sha256: version,
        id: playerId,
        club_id: player.clube_id,
        previous_club_id: player.clube_anterior_id ?? null,
        is_free: isFree,
        name: player.nome,
        source_index: player.indice_origem,
        birth_date: player.data_nascimento,
        base_age_2026: player.idade_base_2026,
        height_cm: player.altura_cm,
        weight_kg: player.peso_kg,
        preferred_foot: player.pe_preferido,
        weak_foot: player.perna_ruim,
        dribbling_skill_stars: player.habilidade_drible_estrelas,
        primary_position: player.posicao,
        secondary_positions: secondaryPositions,
        overall: player.overall,
        attributes: player.atributos,
        summary_attributes: player.resumo_atributos,
        overall_by_position: player.overall_por_posicao,
        potential: player.potencial,
        profile: player.perfil,
        initial_state: player.estado_inicial,
        financial_data: player.financeiro,
        contract_data: player.contrato,
        data_origin: player.origem_dados,
        extra_fields: extraFields(player, [
          "id", "nome", "clube_id", "clube_anterior_id", "indice_origem", "data_nascimento",
          "idade_base_2026", "altura_cm", "peso_kg", "pe_preferido", "perna_ruim",
          "habilidade_drible_estrelas", "posicao", "posicoes_secundarias", "overall",
          "atributos", "resumo_atributos", "overall_por_posicao", "potencial", "perfil",
          "estado_inicial", "financeiro", "contrato", "origem_dados"
        ])
      });
      positionRows.push({
        source_sha256: version,
        player_id: playerId,
        position_code: player.posicao,
        is_primary: true,
        source_order: 0
      });
      for (const [index, position] of secondaryPositions.entries()) {
        positionRows.push({
          source_sha256: version,
          player_id: playerId,
          position_code: position,
          is_primary: false,
          source_order: index
        });
      }
    }
    await this.writePlayerRows(client, playerRows);
    await this.writePositionRows(client, positionRows);
  }

  async publishImport(metadata: CatalogImportMetadata): Promise<void> {
    const client = this.requiredClient(metadata.sourceSha256);
    try {
      await client.query("BEGIN");
      const actual = await this.readCounts(client, metadata.sourceSha256);
      if (!sameCounts(metadata.counts, actual)) {
        throw new Error(
          `Contagem armazenada diverge antes da publicação: esperado ${JSON.stringify(metadata.counts)}; armazenado ${JSON.stringify(actual)}.`
        );
      }
      if (this.activateOnPublish) {
        await client.query(
          "UPDATE catalog_import_versions SET is_active = false WHERE is_active"
        );
      }
      const updated = await client.query(
        `UPDATE catalog_import_versions
         SET status = 'complete', is_active = $3, imported_counts = $2::jsonb,
             failure_detail = NULL, completed_at = clock_timestamp()
         WHERE source_sha256 = $1 AND status = 'importing'`,
        [metadata.sourceSha256, JSON.stringify(actual), this.activateOnPublish]
      );
      if (updated.rowCount !== 1) {
        throw new Error("A versão não estava em estado importing no momento da publicação.");
      }
      await client.query("COMMIT");
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // A conexão será liberada depois de registrar a falha.
      }
      throw error;
    }
    await this.releaseImportClient();
  }

  async failImport(sourceSha256: string, detail: string): Promise<void> {
    const client = this.requiredClient(sourceSha256);
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE catalog_import_versions
         SET status = 'failed', is_active = false, failure_detail = $2
         WHERE source_sha256 = $1 AND status <> 'complete'`,
        [sourceSha256, detail.slice(0, 2000)]
      );
      await client.query("COMMIT");
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Preserve the original failure and always release the connection.
      }
      throw error;
    } finally {
      await this.releaseImportClient();
    }
  }

  async getActiveImportSummary(): Promise<{
    sourceSha256: string;
    counts: CatalogCounts;
    databaseName: string;
  } | null> {
    const result = await this.queryPool.query<{
      source_sha256: string;
      counts: CatalogCounts;
      database_name: string;
    }>(
      `SELECT v.source_sha256,
         jsonb_build_object(
           'countries', (SELECT count(*) FROM catalog_countries c WHERE c.source_sha256 = v.source_sha256),
           'divisions', (SELECT count(*) FROM catalog_divisions d WHERE d.source_sha256 = v.source_sha256),
           'clubs', (SELECT count(*) FROM catalog_clubs c WHERE c.source_sha256 = v.source_sha256),
           'linkedPlayers', (SELECT count(*) FROM catalog_players p WHERE p.source_sha256 = v.source_sha256 AND NOT p.is_free),
           'freePlayers', (SELECT count(*) FROM catalog_players p WHERE p.source_sha256 = v.source_sha256 AND p.is_free),
           'playerOccurrences', (SELECT count(*) FROM catalog_players p WHERE p.source_sha256 = v.source_sha256),
           'stadiums', (SELECT count(*) FROM catalog_stadiums s WHERE s.source_sha256 = v.source_sha256),
           'coaches', (SELECT count(*) FROM catalog_coaches c WHERE c.source_sha256 = v.source_sha256),
           'playerPositions', (SELECT count(*) FROM catalog_player_positions p WHERE p.source_sha256 = v.source_sha256)
         ) AS counts,
         current_database() AS database_name
       FROM catalog_import_versions v
       WHERE v.status = 'complete' AND v.is_active`
    );
    const row = result.rows[0];
    return row
      ? {
          sourceSha256: row.source_sha256,
          counts: row.counts,
          databaseName: row.database_name
        }
      : null;
  }

  async listCountriesWithDivisions(): Promise<
    Awaited<ReturnType<CatalogQueryStore["listCountriesWithDivisions"]>>
  > {
    const active = await this.activeVersion();
    if (!active) return [];
    const result = await this.queryPool.query(
      `SELECT c.id, c.name, c.source_season AS "sourceSeason",
         COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'id', d.id, 'name', d.name, 'competitionSeason', d.competition_season,
               'pyramidLevel', d.pyramid_level, 'sourceOrder', d.source_order,
               'competitionFinancialParameters', d.competition_financial_parameters,
               'extraFields', d.extra_fields
             ) ORDER BY d.source_order
           ) FILTER (WHERE d.id IS NOT NULL), '[]'::jsonb
         ) AS divisions
       FROM catalog_countries c
       LEFT JOIN catalog_divisions d
         ON d.source_sha256 = c.source_sha256 AND d.country_id = c.id
       WHERE c.source_sha256 = $1
       GROUP BY c.id, c.name, c.source_season
       ORDER BY c.name, c.id`,
      [active]
    );
    return result.rows;
  }

  async getActiveCatalogVersion(): Promise<string | null> {
    return this.activeVersion();
  }

  async listClubs(
    filters: Parameters<CatalogQueryStore["listClubs"]>[0]
  ): ReturnType<CatalogQueryStore["listClubs"]> {
    const active = await this.activeVersion();
    if (!active) return { items: [], page: filters.page, pageSize: filters.pageSize, total: 0 };
    const clauses = ["source_sha256 = $1", "country_id = $2"];
    const values: unknown[] = [active, filters.countryId];
    if (filters.divisionId) {
      values.push(filters.divisionId);
      clauses.push(`division_id = $${values.length}`);
    }
    if (filters.nameContains) {
      values.push(filters.nameContains.replace(/[!%_]/g, "!$&"));
      clauses.push(`lower(name) LIKE '%' || lower($${values.length}) || '%' ESCAPE '!'`);
    }
    const where = clauses.join(" AND ");
    const count = await this.queryPool.query<{ total: string }>(
      `SELECT count(*) AS total FROM catalog_clubs WHERE ${where}`,
      values
    );
    const pageValues = [...values, filters.pageSize, (filters.page - 1) * filters.pageSize];
    const rows = await this.queryPool.query(
      `SELECT id, name, country_id AS "countryId", division_id AS "divisionId",
         source_order AS "sourceOrder", reputation, top18_roster_strength AS "top18RosterStrength"
       FROM catalog_clubs WHERE ${where}
       ORDER BY name, id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      pageValues
    );
    return {
      items: rows.rows,
      page: filters.page,
      pageSize: filters.pageSize,
      total: countFromRow(count.rows[0]?.total ?? 0)
    };
  }

  async getClubCalendarReference(
    clubId: string
  ): Promise<Awaited<ReturnType<CatalogQueryStore["getClubCalendarReference"]>>> {
    const active = await this.activeVersion();
    if (!active) return null;
    const result = await this.queryPool.query(
      `SELECT c.id AS "clubId", c.name AS "clubName", country.id AS "countryId",
         country.name AS "countryName", d.id AS "divisionId", d.name AS "divisionName",
         d.competition_season AS "competitionSeason", d.extra_fields AS "extraFields"
       FROM catalog_clubs c
       JOIN catalog_countries country
         ON country.source_sha256 = c.source_sha256 AND country.id = c.country_id
       JOIN catalog_divisions d
         ON d.source_sha256 = c.source_sha256 AND d.id = c.division_id
       WHERE c.source_sha256 = $1 AND c.id = $2`,
      [active, clubId]
    );
    const row = result.rows[0] as (Omit<NonNullable<Awaited<ReturnType<CatalogQueryStore["getClubCalendarReference"]>>>, "competitionSeason"> & {
      competitionSeason: unknown;
    }) | undefined;
    if (!row) return null;
    return { ...row, competitionSeason: normalizeCompetitionSeason(row.competitionSeason) };
  }

  async getClubProfile(clubId: string): Promise<Record<string, unknown> | null> {
    const active = await this.activeVersion();
    if (!active) return null;
    const result = await this.queryPool.query(
      `SELECT
         to_jsonb(c) - 'source_sha256' AS club,
         CASE WHEN s.club_id IS NULL THEN NULL
           ELSE to_jsonb(s) - 'source_sha256' - 'club_id' END AS stadium,
         CASE WHEN t.club_id IS NULL THEN NULL
           ELSE to_jsonb(t) - 'source_sha256' - 'club_id' END AS coach,
         COALESCE((
           SELECT jsonb_agg(
             jsonb_set(
               jsonb_set(
                 jsonb_set(
                   to_jsonb(p) - 'source_sha256' - 'club_id',
                   '{occurrenceId}', to_jsonb(p.id), true
                 ),
                 '{personId}', COALESCE(to_jsonb(identity.person_id), 'null'::jsonb), true
               ),
               '{positions}',
               COALESCE((
                 SELECT jsonb_agg(
                   jsonb_build_object('code', pp.position_code, 'primary', pp.is_primary, 'order', pp.source_order)
                   ORDER BY pp.is_primary DESC, pp.source_order
                 ) FROM catalog_player_positions pp
                 WHERE pp.source_sha256 = p.source_sha256 AND pp.player_id = p.id
               ), '[]'::jsonb)
             ) ORDER BY p.source_index, p.id
           ) FROM catalog_players p
           LEFT JOIN identity_occurrence_assignments identity
             ON identity.source_sha256 = p.source_sha256 AND identity.occurrence_id = p.id
           WHERE p.source_sha256 = c.source_sha256 AND p.club_id = c.id AND NOT p.is_free
         ), '[]'::jsonb) AS roster
       FROM catalog_clubs c
       LEFT JOIN catalog_stadiums s
         ON s.source_sha256 = c.source_sha256 AND s.club_id = c.id
       LEFT JOIN catalog_coaches t
         ON t.source_sha256 = c.source_sha256 AND t.club_id = c.id
       WHERE c.source_sha256 = $1 AND c.id = $2`,
      [active, clubId]
    );
    return result.rows[0] ?? null;
  }

  async getPlayerById(playerId: string): Promise<
    Awaited<ReturnType<CatalogQueryStore["getPlayerById"]>>
  > {
    const active = await this.activeVersion();
    if (!active) return null;
    const result = await this.queryPool.query(
      `SELECT p.id, p.id AS "occurrenceId", identity.person_id AS "personId",
         p.name, p.club_id AS "clubId", origin.country_id AS "countryId",
         origin.division_id AS "divisionId", p.is_free AS "isFree", p.source_index AS "sourceIndex",
         p.base_age_2026 AS "baseAge2026", p.primary_position AS "primaryPosition",
         p.secondary_positions AS "secondaryPositions", p.overall, p.attributes,
         p.summary_attributes AS "summaryAttributes", p.overall_by_position AS "overallByPosition",
         p.potential, p.financial_data AS "financialData"
       FROM catalog_players p
       LEFT JOIN catalog_clubs origin
         ON origin.source_sha256 = p.source_sha256
        AND origin.id = COALESCE(p.club_id, p.previous_club_id)
       LEFT JOIN identity_occurrence_assignments identity
         ON identity.source_sha256 = p.source_sha256 AND identity.occurrence_id = p.id
       WHERE p.source_sha256 = $1 AND p.id = $2`,
      [active, playerId]
    );
    return result.rows[0] ?? null;
  }

  async searchPlayers(
    filters: Parameters<CatalogQueryStore["searchPlayers"]>[0]
  ): ReturnType<CatalogQueryStore["searchPlayers"]> {
    const active = await this.activeVersion();
    if (!active) return { items: [], page: filters.page, pageSize: filters.pageSize, total: 0 };
    const values: unknown[] = [active];
    const clauses = ["p.source_sha256 = $1"];
    const add = (sql: (placeholder: string) => string, value: unknown): void => {
      values.push(value);
      clauses.push(sql(`$${values.length}`));
    };
    if (filters.namePrefix) {
      const escaped = filters.namePrefix.replace(/[!%_]/g, "!$&");
      add((p) => `lower(p.name) LIKE lower(${p}) || '%' ESCAPE '!'`, escaped);
    }
    if (filters.countryId) add((p) => `origin.country_id = ${p}`, filters.countryId);
    if (filters.divisionId) add((p) => `origin.division_id = ${p}`, filters.divisionId);
    if (filters.clubId) add((p) => `p.club_id = ${p}`, filters.clubId);
    if (filters.position) {
      add(
        (p) => `EXISTS (
          SELECT 1 FROM catalog_player_positions pp
          WHERE pp.source_sha256 = p.source_sha256 AND pp.player_id = p.id AND pp.position_code = ${p}
        )`,
        filters.position
      );
    }
    if (filters.minimumOverall !== undefined) {
      add((p) => `p.overall >= ${p}`, filters.minimumOverall);
    }
    if (filters.maximumOverall !== undefined) {
      add((p) => `p.overall <= ${p}`, filters.maximumOverall);
    }
    if (filters.minimumBaseAge2026 !== undefined) {
      add((p) => `p.base_age_2026 >= ${p}`, filters.minimumBaseAge2026);
    }
    if (filters.maximumBaseAge2026 !== undefined) {
      add((p) => `p.base_age_2026 <= ${p}`, filters.maximumBaseAge2026);
    }
    if (filters.isFree !== undefined) add((p) => `p.is_free = ${p}`, filters.isFree);
    const where = clauses.join(" AND ");
    const from = `FROM catalog_players p
      LEFT JOIN catalog_clubs origin
        ON origin.source_sha256 = p.source_sha256
       AND origin.id = COALESCE(p.club_id, p.previous_club_id)
      LEFT JOIN identity_occurrence_assignments identity
        ON identity.source_sha256 = p.source_sha256 AND identity.occurrence_id = p.id
      WHERE ${where}`;
    const count = await this.queryPool.query<{ total: string }>(
      `SELECT count(*) AS total ${from}`,
      values
    );
    const pageValues = [...values, filters.pageSize, (filters.page - 1) * filters.pageSize];
    const rows = await this.queryPool.query(
      `SELECT p.id, p.id AS "occurrenceId", identity.person_id AS "personId",
         p.name, p.club_id AS "clubId", origin.country_id AS "countryId",
         origin.division_id AS "divisionId", p.is_free AS "isFree", p.source_index AS "sourceIndex",
         p.base_age_2026 AS "baseAge2026", p.primary_position AS "primaryPosition",
         p.secondary_positions AS "secondaryPositions", p.overall, p.attributes,
         p.summary_attributes AS "summaryAttributes", p.overall_by_position AS "overallByPosition",
         p.potential, p.financial_data AS "financialData"
       ${from}
       ORDER BY p.name, p.id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      pageValues
    );
    return {
      items: rows.rows,
      page: filters.page,
      pageSize: filters.pageSize,
      total: countFromRow(count.rows[0]?.total ?? 0)
    };
  }

  private async writeClubRows(client: PoolClient, rows: SourceObject[]): Promise<void> {
    await this.writeBatches(
      client,
      `INSERT INTO catalog_clubs
        (source_sha256, id, country_id, division_id, name, source_order, reputation,
         top18_roster_strength, financial_data, initial_academy_data, extra_fields)
       SELECT source_sha256, id, country_id, division_id, name, source_order, reputation,
         top18_roster_strength, financial_data, initial_academy_data, extra_fields
       FROM jsonb_to_recordset($1::jsonb) AS item(
         source_sha256 text, id text, country_id text, division_id text, name text,
         source_order integer, reputation numeric, top18_roster_strength numeric,
         financial_data jsonb, initial_academy_data jsonb, extra_fields jsonb)
       ON CONFLICT (source_sha256, id) DO UPDATE SET
         country_id = EXCLUDED.country_id, division_id = EXCLUDED.division_id,
         name = EXCLUDED.name, source_order = EXCLUDED.source_order,
         reputation = EXCLUDED.reputation, top18_roster_strength = EXCLUDED.top18_roster_strength,
         financial_data = EXCLUDED.financial_data, initial_academy_data = EXCLUDED.initial_academy_data,
         extra_fields = EXCLUDED.extra_fields`,
      rows,
      250,
      "clube"
    );
  }

  private async writeStadiumRows(client: PoolClient, rows: SourceObject[]): Promise<void> {
    await this.writeBatches(
      client,
      `INSERT INTO catalog_stadiums
        (source_sha256, club_id, source_id, name, estimated_capacity, comfort,
         estimated_base_occupancy, base_ticket_price, ticket_prices_by_category,
         improvement_parameters, extra_fields)
       SELECT source_sha256, club_id, source_id, name, estimated_capacity, comfort,
         estimated_base_occupancy, base_ticket_price, ticket_prices_by_category,
         improvement_parameters, extra_fields
       FROM jsonb_to_recordset($1::jsonb) AS item(
         source_sha256 text, club_id text, source_id text, name text, estimated_capacity integer,
         comfort numeric, estimated_base_occupancy numeric, base_ticket_price numeric,
         ticket_prices_by_category jsonb, improvement_parameters jsonb, extra_fields jsonb)
       ON CONFLICT (source_sha256, club_id) DO UPDATE SET
         source_id = EXCLUDED.source_id, name = EXCLUDED.name,
         estimated_capacity = EXCLUDED.estimated_capacity, comfort = EXCLUDED.comfort,
         estimated_base_occupancy = EXCLUDED.estimated_base_occupancy,
         base_ticket_price = EXCLUDED.base_ticket_price,
         ticket_prices_by_category = EXCLUDED.ticket_prices_by_category,
         improvement_parameters = EXCLUDED.improvement_parameters, extra_fields = EXCLUDED.extra_fields`,
      rows,
      250,
      "estádio"
    );
  }

  private async writeCoachRows(client: PoolClient, rows: SourceObject[]): Promise<void> {
    await this.writeBatches(
      client,
      `INSERT INTO catalog_coaches
        (source_sha256, id, club_id, name, overall, stars, preferred_style,
         preferred_formation, style_mastery, attributes, monthly_salary, profile_origin, extra_fields)
       SELECT source_sha256, id, club_id, name, overall, stars, preferred_style,
         preferred_formation, style_mastery, attributes, monthly_salary, profile_origin, extra_fields
       FROM jsonb_to_recordset($1::jsonb) AS item(
         source_sha256 text, id text, club_id text, name text, overall integer, stars integer,
         preferred_style text, preferred_formation text, style_mastery jsonb, attributes jsonb,
         monthly_salary numeric, profile_origin text, extra_fields jsonb)
       ON CONFLICT (source_sha256, id) DO UPDATE SET
         club_id = EXCLUDED.club_id, name = EXCLUDED.name, overall = EXCLUDED.overall,
         stars = EXCLUDED.stars, preferred_style = EXCLUDED.preferred_style,
         preferred_formation = EXCLUDED.preferred_formation, style_mastery = EXCLUDED.style_mastery,
         attributes = EXCLUDED.attributes, monthly_salary = EXCLUDED.monthly_salary,
         profile_origin = EXCLUDED.profile_origin, extra_fields = EXCLUDED.extra_fields`,
      rows,
      250,
      "treinador"
    );
  }

  private async writePlayerRows(client: PoolClient, rows: SourceObject[]): Promise<void> {
    await this.writeBatches(
      client,
      `INSERT INTO catalog_players
        (source_sha256, id, club_id, previous_club_id, is_free, name, source_index,
         birth_date, base_age_2026, height_cm, weight_kg, preferred_foot, weak_foot,
         dribbling_skill_stars, primary_position, secondary_positions, overall, attributes,
         summary_attributes, overall_by_position, potential, profile, initial_state,
         financial_data, contract_data, data_origin, extra_fields)
       SELECT source_sha256, id, club_id, previous_club_id, is_free, name, source_index,
         birth_date, base_age_2026, height_cm, weight_kg, preferred_foot, weak_foot,
         dribbling_skill_stars, primary_position, secondary_positions, overall, attributes,
         summary_attributes, overall_by_position, potential, profile, initial_state,
         financial_data, contract_data, data_origin, extra_fields
       FROM jsonb_to_recordset($1::jsonb) AS item(
         source_sha256 text, id text, club_id text, previous_club_id text, is_free boolean,
         name text, source_index integer, birth_date date, base_age_2026 integer,
         height_cm integer, weight_kg integer, preferred_foot text, weak_foot integer,
         dribbling_skill_stars integer, primary_position text, secondary_positions text[],
         overall integer, attributes jsonb, summary_attributes jsonb, overall_by_position jsonb,
         potential jsonb, profile jsonb, initial_state jsonb, financial_data jsonb,
         contract_data jsonb, data_origin jsonb, extra_fields jsonb)
       ON CONFLICT (source_sha256, id) DO UPDATE SET
         club_id = EXCLUDED.club_id, previous_club_id = EXCLUDED.previous_club_id,
         is_free = EXCLUDED.is_free, name = EXCLUDED.name, source_index = EXCLUDED.source_index,
         birth_date = EXCLUDED.birth_date, base_age_2026 = EXCLUDED.base_age_2026,
         height_cm = EXCLUDED.height_cm, weight_kg = EXCLUDED.weight_kg,
         preferred_foot = EXCLUDED.preferred_foot, weak_foot = EXCLUDED.weak_foot,
         dribbling_skill_stars = EXCLUDED.dribbling_skill_stars,
         primary_position = EXCLUDED.primary_position, secondary_positions = EXCLUDED.secondary_positions,
         overall = EXCLUDED.overall, attributes = EXCLUDED.attributes,
         summary_attributes = EXCLUDED.summary_attributes, overall_by_position = EXCLUDED.overall_by_position,
         potential = EXCLUDED.potential, profile = EXCLUDED.profile, initial_state = EXCLUDED.initial_state,
         financial_data = EXCLUDED.financial_data, contract_data = EXCLUDED.contract_data,
         data_origin = EXCLUDED.data_origin, extra_fields = EXCLUDED.extra_fields`,
      rows,
      250,
      "jogador"
    );
  }

  private async writePositionRows(client: PoolClient, rows: SourceObject[]): Promise<void> {
    await this.writeBatches(
      client,
      `INSERT INTO catalog_player_positions
        (source_sha256, player_id, position_code, is_primary, source_order)
       SELECT source_sha256, player_id, position_code, is_primary, source_order
       FROM jsonb_to_recordset($1::jsonb) AS item(
         source_sha256 text, player_id text, position_code text,
         is_primary boolean, source_order integer)
       ON CONFLICT (source_sha256, player_id, is_primary, source_order)
       DO UPDATE SET position_code = EXCLUDED.position_code`,
      rows,
      1000,
      "posição de atleta"
    );
  }

  private async writeBatches(
    client: PoolClient,
    sql: string,
    rows: SourceObject[],
    batchSize: number,
    entityName: string
  ): Promise<void> {
    for (let start = 0; start < rows.length; start += batchSize) {
      const batch = rows.slice(start, start + batchSize);
      await client.query("BEGIN");
      try {
        await client.query(sql, [JSON.stringify(batch)]);
        await client.query("COMMIT");
      } catch {
        try {
          await client.query("ROLLBACK");
        } catch {
          // The import remains non-published and is marked failed by the use case.
        }
        for (const row of batch) {
          await client.query("BEGIN");
          try {
            await client.query(sql, [JSON.stringify([row])]);
            await client.query("COMMIT");
          } catch (rowError) {
            try {
              await client.query("ROLLBACK");
            } catch {
              // The failing batch is left staged and cannot be published.
            }
            const identity = String(
              row.id ?? row.player_id ?? row.club_id ?? row.data_key ?? "sem ID"
            );
            throw new Error(
              `Falha no lote de ${entityName}, registro ${identity}: ${errorText(rowError)}`,
              { cause: rowError }
            );
          }
        }
      }
    }
  }

  private async readCounts(client: PoolClient, sourceSha256: string): Promise<CatalogCounts> {
    const result = await client.query(
      `SELECT
         (SELECT count(*) FROM catalog_countries WHERE source_sha256 = $1) AS countries,
         (SELECT count(*) FROM catalog_divisions WHERE source_sha256 = $1) AS divisions,
         (SELECT count(*) FROM catalog_clubs WHERE source_sha256 = $1) AS clubs,
         (SELECT count(*) FROM catalog_players WHERE source_sha256 = $1 AND NOT is_free) AS "linkedPlayers",
         (SELECT count(*) FROM catalog_players WHERE source_sha256 = $1 AND is_free) AS "freePlayers",
         (SELECT count(*) FROM catalog_players WHERE source_sha256 = $1) AS "playerOccurrences",
         (SELECT count(*) FROM catalog_stadiums WHERE source_sha256 = $1) AS stadiums,
         (SELECT count(*) FROM catalog_coaches WHERE source_sha256 = $1) AS coaches,
         (SELECT count(*) FROM catalog_player_positions WHERE source_sha256 = $1) AS "playerPositions"`,
      [sourceSha256]
    );
    const row = result.rows[0] as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, countFromRow(value)])
    ) as unknown as CatalogCounts;
  }

  private async activeVersion(): Promise<string | null> {
    const result = await this.queryPool.query<{ source_sha256: string }>(
      "SELECT source_sha256 FROM catalog_import_versions WHERE status = 'complete' AND is_active"
    );
    return result.rows[0]?.source_sha256 ?? null;
  }

  private requiredClient(sourceSha256: string): PoolClient {
    if (!this.importClient || this.lockedHash !== sourceSha256) {
      throw new Error("Não há uma sessão de importação ativa para este hash.");
    }
    return this.importClient;
  }

  private async releaseImportClient(): Promise<void> {
    const client = this.importClient;
    this.importClient = null;
    this.lockedHash = null;
    if (client) await this.unlockAndRelease(client);
  }

  private async unlockAndRelease(client: PoolClient): Promise<void> {
    try {
      await client.query("SELECT pg_advisory_unlock(hashtext($1))", [IMPORT_LOCK]);
    } finally {
      client.release();
    }
  }
}
