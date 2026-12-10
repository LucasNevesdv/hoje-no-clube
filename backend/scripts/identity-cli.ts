import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  DetectIdentityCandidates,
  ManageIdentityReconciliation
} from "../src/modules/identity-reconciliation/application/index.js";
import type {
  IdentityReferenceGroup,
  IdentityDecisionType,
  RecordIdentityDecisionInput
} from "../src/modules/identity-reconciliation/domain/model.js";
import { PostgresIdentityReconciliationStore } from "../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import {
  runMigrations,
  verifyDatabaseIdentity
} from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readMigratorDatabaseUrl } from "../src/shared/config/database-config.js";

const decisionTypes = new Set<IdentityDecisionType>([
  "same_person",
  "different_people",
  "incorrect_reference",
  "pending_evidence"
]);

function parseArguments(args: string[]): { positional: string[]; options: Record<string, string> } {
  const positional: string[] = [];
  const options: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 1) {
    const current = args[index];
    if (!current) continue;
    if (!current.startsWith("--")) {
      positional.push(current);
      continue;
    }
    const name = current.slice(2);
    const value = args[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`A opção --${name} exige um valor.`);
    options[name] = value;
    index += 1;
  }
  return { positional, options };
}

function integerOption(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`--${name} precisa ser inteiro positivo.`);
  return parsed;
}

function requiredOption(options: Record<string, string>, name: string): string {
  const value = options[name]?.trim();
  if (!value) throw new Error(`A opção --${name} é obrigatória.`);
  return value;
}

function isDecisionType(value: unknown): value is IdentityDecisionType {
  return typeof value === "string" && decisionTypes.has(value as IdentityDecisionType);
}

async function readAuditedReferenceGroups(): Promise<IdentityReferenceGroup[]> {
  const path = resolve("data/source/futebas_auditoria_enriquecimento.json");
  const audit = JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")) as {
    referencias_repetidas?: Array<{ id_fc26?: unknown; jogadores_ids?: unknown }>;
  };
  if (!Array.isArray(audit.referencias_repetidas)) {
    throw new Error("A auditoria não contém referencias_repetidas para a geração de candidatos.");
  }
  return audit.referencias_repetidas.flatMap((group) => {
    if (typeof group.id_fc26 !== "string" || !Array.isArray(group.jogadores_ids)) return [];
    const occurrenceIds = group.jogadores_ids.filter((id): id is string => typeof id === "string");
    return [{ source: "futebas_auditoria_enriquecimento.json:referencias_repetidas", value: group.id_fc26, occurrenceIds }];
  });
}

async function readDecisionFile(path: string): Promise<RecordIdentityDecisionInput> {
  const contents = (await readFile(resolve(path), "utf8")).replace(/^\uFEFF/, "");
  const parsed = JSON.parse(contents) as Partial<RecordIdentityDecisionInput>;
  if (!parsed.candidateId || !isDecisionType(parsed.decision)) {
    throw new Error("O arquivo precisa conter candidateId e um tipo de decisão permitido.");
  }
  if (!Array.isArray(parsed.evidence)) throw new Error("O arquivo precisa conter uma lista evidence.");
  return parsed as RecordIdentityDecisionInput;
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const { positional, options } = parseArguments(rest);
  if (!command) {
    throw new Error("Uso: identity-cli.ts <scan|candidates|case|decide|result|history> [opções].");
  }
  const pool = createPostgresPool(readMigratorDatabaseUrl("development"), 2);
  try {
    await verifyDatabaseIdentity(pool, "development", "futebas_migrator");
    await runMigrations(pool, "development", resolve("backend/migrations"));
    const store = new PostgresIdentityReconciliationStore(pool);
    const manager = new ManageIdentityReconciliation(store);
    if (command === "scan") {
      const referenceGroups = await readAuditedReferenceGroups();
      const result = await new DetectIdentityCandidates(store).execute({
        countryId: options.country,
        clubId: options.club
      }, referenceGroups);
      console.info(JSON.stringify(result, null, 2));
      return;
    }
    if (command === "candidates") {
      const result = await manager.listCandidates({
        countryId: options.country,
        clubId: options.club,
        status: options.status as IdentityDecisionType | "undecided" | undefined,
        page: integerOption(options.page, 1, "page"),
        pageSize: integerOption(options["page-size"], 25, "page-size")
      });
      console.info(JSON.stringify(result, null, 2));
      return;
    }
    if (command === "case") {
      const candidateId = options.candidate ?? positional[0];
      if (!candidateId) throw new Error("Informe o candidate_id do caso.");
      const result = await manager.getCandidate(candidateId);
      if (!result) throw new Error("Caso não encontrado na versão ativa.");
      console.info(JSON.stringify(result, null, 2));
      return;
    }
    if (command === "decide") {
      const input = await readDecisionFile(requiredOption(options, "file"));
      const result = await manager.recordDecision(input);
      console.info(JSON.stringify(result, null, 2));
      return;
    }
    if (command === "result") {
      const occurrenceId = options.occurrence ?? positional[0];
      if (!occurrenceId) throw new Error("Informe o occurrence_id.");
      const result = await manager.getResult(occurrenceId);
      if (!result) throw new Error("Identidade inicial não encontrada; execute identity:scan primeiro.");
      console.info(JSON.stringify(result, null, 2));
      return;
    }
    if (command === "history") {
      const candidateId = options.candidate ?? positional[0];
      if (!candidateId) throw new Error("Informe o candidate_id do caso.");
      console.info(JSON.stringify(await manager.listDecisionHistory(candidateId), null, 2));
      return;
    }
    throw new Error("Comando desconhecido. Use scan, candidates, case, decide, result ou history.");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Falha na reconciliação de identidades.";
  console.error(`Reconciliação interrompida: ${message}`);
  process.exitCode = 1;
});
