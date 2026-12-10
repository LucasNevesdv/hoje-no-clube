import {
  type CatalogCounts,
  type CatalogDocument,
  type SourceObject
} from "./model.js";

export class CatalogInputError extends Error {
  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "CatalogInputError";
  }
}

function object(value: unknown, path: string): SourceObject {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new CatalogInputError(path, "era esperado um objeto.");
  }
  return value as SourceObject;
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new CatalogInputError(path, "era esperado um array.");
  }
  return value;
}

function string(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new CatalogInputError(path, "era esperada uma string não vazia.");
  }
  return value;
}

function season(value: unknown, path: string): string | number {
  if (typeof value === "string") return string(value, path);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  throw new CatalogInputError(path, "era esperado um rótulo de temporada string ou numérico.");
}

function nullableString(value: unknown, path: string): string | null {
  if (value === null) return null;
  return string(value, path);
}

function number(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new CatalogInputError(path, "era esperado um número finito.");
  }
  return value;
}

function integer(value: unknown, path: string): number {
  const result = number(value, path);
  if (!Number.isInteger(result)) {
    throw new CatalogInputError(path, "era esperado um número inteiro.");
  }
  return result;
}

function id(value: unknown, path: string): string {
  return string(value, path);
}

function uniqueId(value: unknown, path: string, known: Set<string>): string {
  const result = id(value, path);
  if (known.has(result)) {
    throw new CatalogInputError(path, `ID duplicado: ${result}.`);
  }
  known.add(result);
  return result;
}

function numberObject(value: unknown, path: string): SourceObject {
  const result = object(value, path);
  for (const [key, item] of Object.entries(result)) {
    number(item, `${path}.${key}`);
  }
  return result;
}

function stringArray(value: unknown, path: string): string[] {
  return array(value, path).map((item, index) =>
    string(item, `${path}[${index}]`)
  );
}

function checkDate(value: unknown, path: string): string | null {
  if (value === null) return null;
  const result = string(value, path);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    throw new CatalogInputError(path, "data deve usar o formato YYYY-MM-DD.");
  }
  const parsed = new Date(`${result}T00:00:00.000Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== result) {
    throw new CatalogInputError(path, "data civil inválida.");
  }
  return result;
}

function requiredObject(record: SourceObject, key: string, path: string): SourceObject {
  return object(record[key], `${path}.${key}`);
}

function optionalInteger(record: SourceObject, key: string, path: string): void {
  if (record[key] !== undefined && record[key] !== null) {
    integer(record[key], `${path}.${key}`);
  }
}

function player(
  value: unknown,
  path: string,
  expectedClubId: string | null,
  clubIds: Set<string>,
  playerIds: Set<string>
): { positions: number; previousClubId: string | null } {
  const record = object(value, path);
  uniqueId(record.id, `${path}.id`, playerIds);
  string(record.nome, `${path}.nome`);
  const currentClubId = nullableString(record.clube_id, `${path}.clube_id`);
  if (currentClubId !== expectedClubId) {
    throw new CatalogInputError(
      `${path}.clube_id`,
      `vínculo recebido ${String(currentClubId)} não corresponde ao clube de origem ${String(expectedClubId)}.`
    );
  }
  if (currentClubId !== null && !clubIds.has(currentClubId)) {
    throw new CatalogInputError(`${path}.clube_id`, `clube inexistente: ${currentClubId}.`);
  }
  integer(record.indice_origem, `${path}.indice_origem`);
  checkDate(record.data_nascimento, `${path}.data_nascimento`);
  optionalInteger(record, "idade_base_2026", path);
  optionalInteger(record, "altura_cm", path);
  optionalInteger(record, "peso_kg", path);
  if (record.pe_preferido !== undefined && record.pe_preferido !== null) {
    string(record.pe_preferido, `${path}.pe_preferido`);
  }
  optionalInteger(record, "perna_ruim", path);
  optionalInteger(record, "habilidade_drible_estrelas", path);
  string(record.posicao, `${path}.posicao`);
  const secondary = stringArray(record.posicoes_secundarias, `${path}.posicoes_secundarias`);
  integer(record.overall, `${path}.overall`);
  numberObject(record.atributos, `${path}.atributos`);
  numberObject(record.resumo_atributos, `${path}.resumo_atributos`);
  numberObject(record.overall_por_posicao, `${path}.overall_por_posicao`);
  const potential = requiredObject(record, "potencial", path);
  const interval = requiredObject(potential, "intervalo", `${path}.potencial`);
  integer(interval.min, `${path}.potencial.intervalo.min`);
  integer(interval.max, `${path}.potencial.intervalo.max`);
  requiredObject(record, "perfil", path);
  requiredObject(record, "estado_inicial", path);
  requiredObject(record, "financeiro", path);
  requiredObject(record, "contrato", path);
  requiredObject(record, "origem_dados", path);

  const previousClubId =
    record.clube_anterior_id === undefined
      ? null
      : nullableString(record.clube_anterior_id, `${path}.clube_anterior_id`);
  return { positions: secondary.length + 1, previousClubId };
}

export interface ValidatedCatalog {
  document: CatalogDocument;
  counts: CatalogCounts;
}

export function validateCatalog(input: unknown): ValidatedCatalog {
  const root = object(input, "$arquivo");
  if (root.formato !== "futebas-paises-enriquecidos-v2") {
    throw new CatalogInputError(
      "$.formato",
      "formato esperado: futebas-paises-enriquecidos-v2."
    );
  }
  const countries = array(root.paises, "$.paises");
  const freePlayers = array(root.jogadores_livres, "$.jogadores_livres");
  for (const key of [
    "metadados_preparacao",
    "regras_inicializacao",
    "catalogo_patrocinadores",
    "parametros_mercado",
    "parametros_continentais_financeiros"
  ]) {
    if (root[key] === undefined) {
      throw new CatalogInputError(`$.${key}`, "campo obrigatório ausente.");
    }
  }

  const countryIds = new Set<string>();
  const divisionIds = new Set<string>();
  const clubIds = new Set<string>();
  const coachIds = new Set<string>();
  const playerIds = new Set<string>();
  const knownClubIds = new Set<string>();
  let divisionCount = 0;
  let linkedPlayers = 0;
  let positionCount = 0;
  let stadiumCount = 0;

  for (const [countryIndex, countryValue] of countries.entries()) {
    const countryPath = `$.paises[${countryIndex}]`;
    const countryRecord = object(countryValue, countryPath);
    const countryId = uniqueId(countryRecord.id, `${countryPath}.id`, countryIds);
    string(countryRecord.pais, `${countryPath}.pais`);
    season(countryRecord.temporada_origem, `${countryPath}.temporada_origem`);
    string(countryRecord.arquivo_origem, `${countryPath}.arquivo_origem`);
    requiredObject(countryRecord, "parametros_economicos", countryPath);
    const divisions = array(countryRecord.divisoes, `${countryPath}.divisoes`);

    for (const [divisionIndex, divisionValue] of divisions.entries()) {
      const divisionPath = `${countryPath}.divisoes[${divisionIndex}]`;
      const divisionRecord = object(divisionValue, divisionPath);
      const divisionId = uniqueId(divisionRecord.id, `${divisionPath}.id`, divisionIds);
      string(divisionRecord.nome, `${divisionPath}.nome`);
      season(divisionRecord.temporada_competicao, `${divisionPath}.temporada_competicao`);
      integer(divisionRecord.nivel_piramide, `${divisionPath}.nivel_piramide`);
      requiredObject(divisionRecord, "parametros_financeiros_competicoes", divisionPath);
      const clubs = array(divisionRecord.clubes, `${divisionPath}.clubes`);
      divisionCount += 1;

      for (const [clubIndex, clubValue] of clubs.entries()) {
        const clubPath = `${divisionPath}.clubes[${clubIndex}]`;
        const clubRecord = object(clubValue, clubPath);
        const clubId = uniqueId(clubRecord.id, `${clubPath}.id`, clubIds);
        knownClubIds.add(clubId);
        if (clubRecord.pais_id !== countryId) {
          throw new CatalogInputError(`${clubPath}.pais_id`, "referência de país divergente do pai.");
        }
        if (clubRecord.divisao_id !== divisionId) {
          throw new CatalogInputError(`${clubPath}.divisao_id`, "referência de divisão divergente do pai.");
        }
        string(clubRecord.clube, `${clubPath}.clube`);
        string(clubRecord.treinador, `${clubPath}.treinador`);
        number(clubRecord.reputacao, `${clubPath}.reputacao`);
        number(clubRecord.forca_elenco_top18, `${clubPath}.forca_elenco_top18`);
        requiredObject(clubRecord, "financeiro", clubPath);
        requiredObject(clubRecord, "base_inicial", clubPath);

        const stadiumPath = `${clubPath}.estadio`;
        const stadium = requiredObject(clubRecord, "estadio", clubPath);
        id(stadium.id, `${stadiumPath}.id`);
        stadiumCount += 1;
        string(stadium.nome, `${stadiumPath}.nome`);
        integer(stadium.capacidade_estimada, `${stadiumPath}.capacidade_estimada`);
        number(stadium.conforto, `${stadiumPath}.conforto`);
        number(stadium.ocupacao_base_estimada, `${stadiumPath}.ocupacao_base_estimada`);
        number(stadium.preco_ingresso_base, `${stadiumPath}.preco_ingresso_base`);
        requiredObject(stadium, "ingressos_por_categoria", stadiumPath);
        requiredObject(stadium, "melhorias", stadiumPath);

        const coachPath = `${clubPath}.perfil_treinador`;
        const coach = requiredObject(clubRecord, "perfil_treinador", clubPath);
        uniqueId(coach.id, `${coachPath}.id`, coachIds);
        string(coach.nome, `${coachPath}.nome`);
        integer(coach.overall, `${coachPath}.overall`);
        integer(coach.estrelas, `${coachPath}.estrelas`);
        string(coach.estilo_preferido, `${coachPath}.estilo_preferido`);
        string(coach.formacao_preferida, `${coachPath}.formacao_preferida`);
        numberObject(coach.dominio_estilos, `${coachPath}.dominio_estilos`);
        numberObject(coach.atributos, `${coachPath}.atributos`);
        number(coach.salario_mensal, `${coachPath}.salario_mensal`);
        string(coach.origem_perfil, `${coachPath}.origem_perfil`);

        const squad = array(clubRecord.jogadores, `${clubPath}.jogadores`);
        for (const [playerIndex, playerValue] of squad.entries()) {
          const result = player(
            playerValue,
            `${clubPath}.jogadores[${playerIndex}]`,
            clubId,
            knownClubIds,
            playerIds
          );
          linkedPlayers += 1;
          positionCount += result.positions;
        }
      }
    }
  }

  let freePositionCount = 0;
  for (const [index, value] of freePlayers.entries()) {
    const result = player(
      value,
      `$.jogadores_livres[${index}]`,
      null,
      knownClubIds,
      playerIds
    );
    if (result.previousClubId !== null && !clubIds.has(result.previousClubId)) {
      throw new CatalogInputError(
        `$.jogadores_livres[${index}].clube_anterior_id`,
        `clube anterior inexistente: ${result.previousClubId}.`
      );
    }
    freePositionCount += result.positions;
  }

  const counts: CatalogCounts = {
    countries: countries.length,
    divisions: divisionCount,
    clubs: clubIds.size,
    linkedPlayers,
    freePlayers: freePlayers.length,
    playerOccurrences: playerIds.size,
    stadiums: stadiumCount,
    coaches: coachIds.size,
    playerPositions: positionCount + freePositionCount
  };
  return { document: root as CatalogDocument, counts };
}
