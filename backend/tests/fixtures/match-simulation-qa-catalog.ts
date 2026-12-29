import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { ImportCatalog } from "../../src/modules/catalog/application/use-cases/import-catalog.js";
import { PostgresCatalogStore } from "../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { PostgresIdentityReconciliationStore } from "../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { PostgresWorldBasePreparation } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js";
import { formations } from "../../src/modules/tactics/domain/lineup.js";
import { tacticPlayer, tacticsClub } from "./catalog/tactics-fixture.js";

export const qaAwayClub = "fixture-club-eastfield";

export async function prepareMatchQaCatalog(pool: Pool): Promise<string> {
  type SourceClub = { id: string; jogadores: Record<string, unknown>[] };
  type Fixture = { _fixture: Record<string, unknown>; paises: { divisoes: { clubes: SourceClub[] }[] }[] };
  const raw = await readFile("backend/tests/fixtures/catalog/catalog-small-v1.json", "utf8");
  const document = JSON.parse(raw) as Fixture;
  document._fixture.variant = "match-simulation-qa-v1";
  const clubs = document.paises.flatMap(country => country.divisoes.flatMap(division => division.clubes));
  const positions = formations.find(formation => formation.id === "4-3-3")!.slots;
  for (const [clubId, players] of [[tacticsClub, 50], [qaAwayClub, 22]] as const) {
    const club = clubs.find(item => item.id === clubId)!;
    const template = club.jogadores[0]!;
    club.jogadores = Array.from({ length: players }, (_, index) => {
      const position = positions[index % positions.length]!.position;
      return {
        ...structuredClone(template),
        id: clubId === tacticsClub ? tacticPlayer(index) : "match-qa-away-" + index,
        clube_id: clubId,
        indice_origem: index,
        nome: "Atleta QA " + index,
        posicao: position,
        posicoes_secundarias: [],
        overall: 60,
        overall_por_posicao: { [position]: 60 },
        atributos: { passe_curto: 60, controle_bola: 60, marcacao: 60, finalizacao: 60, gk_reflexos: 60 }
      };
    });
  }
  const source = Buffer.from(JSON.stringify(document));
  const hash = createHash("sha256").update(source).digest("hex");
  const validated = validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(pool, pool, false)).execute({
    sourceSha256: hash, sourceFile: "synthetic-fixture/match-simulation-qa-v1",
    sourceBytes: source.length, format: validated.document.formato
  }, validated.document, false);
  await new PostgresIdentityReconciliationStore(pool).initializeAssignments(hash);
  await new PostgresWorldBasePreparation(pool).prepare(hash);
  return hash;
}