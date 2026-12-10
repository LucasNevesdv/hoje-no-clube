import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { buildCoverageInventory } from "../src/modules/competition-catalog/application/index.js";
import type { CatalogReferenceIndex, SportsCatalogDocument } from "../src/modules/competition-catalog/domain/model.js";
import { validateSportsCatalogDocument } from "../src/modules/competition-catalog/domain/validate.js";
import { PostgresCatalogCoverageReader } from "../src/modules/competition-catalog/infrastructure/postgres/postgres-catalog-coverage-reader.js";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { readRuntimeDatabaseUrl } from "../src/shared/config/database-config.js";

async function writeCoverageInventory(): Promise<void> {
  const pool = createPostgresPool(readRuntimeDatabaseUrl("development"), 1);
  try {
    await verifyDatabaseIdentity(pool, "development", "futebas_app");
    const snapshot = await new PostgresCatalogCoverageReader(pool).readActiveCatalog();
    if (!snapshot) throw new Error("gestor_futebol_dev não contém catálogo completo ativo.");
    const inventory = buildCoverageInventory(snapshot);
    const outputPath = resolve("data/catalog/schema/coverage-inventory-v1.json");
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(inventory, null, 2)}\n`, "utf8");
    console.info(JSON.stringify({
      database: snapshot.databaseName,
      sourceCatalogSha256: snapshot.sourceSha256,
      output: "data/catalog/schema/coverage-inventory-v1.json",
      counts: inventory.counts
    }, null, 2));
  } finally {
    await pool.end();
  }
}

function arrayIds(input: unknown, key: string): string[] {
  if (typeof input !== "object" || input === null || !Array.isArray((input as Record<string, unknown>)[key])) return [];
  return ((input as Record<string, unknown>)[key] as unknown[]).flatMap((entry) => {
    if (typeof entry !== "object" || entry === null || typeof (entry as Record<string, unknown>).id !== "string") return [];
    return [(entry as Record<string, unknown>).id as string];
  });
}

async function validateContractFile(file: string): Promise<void> {
  const filePath = resolve(file);
  const input = JSON.parse(await readFile(filePath, "utf8")) as unknown;
  const pool = createPostgresPool(readRuntimeDatabaseUrl("development"), 1);
  try {
    await verifyDatabaseIdentity(pool, "development", "futebas_app");
    const active = await new PostgresCatalogCoverageReader(pool).readActiveReferenceIndex();
    if (!active) throw new Error("gestor_futebol_dev não contém catálogo completo ativo.");
    const associations = arrayIds(input, "associations");
    const confederations = arrayIds(input, "confederations");
    const references: CatalogReferenceIndex = {
      ...active.references,
      associations: new Set(associations),
      confederations: new Set(confederations)
    };
    const contract = input as SportsCatalogDocument;
    const issues = validateSportsCatalogDocument(input, references);
    if (contract.sourceCatalogSha256 !== active.sourceSha256) {
      issues.push({
        path: "sourceCatalogSha256",
        code: "catalog.active-version",
        message: `O arquivo declara outra versão; a versão ativa em gestor_futebol_dev é ${active.sourceSha256}.`
      });
    }
    if (issues.length > 0) {
      console.error(JSON.stringify({ file, issueCount: issues.length, issues }, null, 2));
      process.exitCode = 1;
      return;
    }
    console.info(JSON.stringify({
      file,
      database: "gestor_futebol_dev",
      sourceCatalogSha256: active.sourceSha256,
      status: "valid",
      countries: active.references.countries.size,
      divisionRecords: active.references.divisions.size,
      clubs: active.references.clubs.size,
      playerOccurrences: active.references.playerOccurrences.size
    }, null, 2));
  } finally {
    await pool.end();
  }
}

try {
  const operation = process.argv[2];
  if (operation === "inventory") await writeCoverageInventory();
  else if (operation === "validate") {
    const fileIndex = process.argv.indexOf("--file");
    const file = fileIndex >= 0 ? process.argv[fileIndex + 1] : undefined;
    if (!file) throw new Error("Uso: sports-catalog-cli.ts validate --file <arquivo.json>.");
    await validateContractFile(file);
  } else throw new Error("Uso: sports-catalog-cli.ts <inventory|validate --file arquivo.json>.");
} catch (error) {
  const detail = error instanceof Error ? error.message : "Erro não identificado.";
  console.error(`Inventário esportivo não gerado: ${detail}`);
  process.exitCode = 1;
}
