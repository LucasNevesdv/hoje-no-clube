import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Pool, PoolClient } from "pg";
import { DatabaseIdentityError } from "./database-identity-error.js";
import {
  databaseMarker,
  databaseName,
  type DatabaseTarget
} from "../../../../shared/config/database-config.js";

interface MigrationFile {
  version: string;
  checksum: string;
  sql: string;
}

interface AppliedMigration {
  version: string;
  checksum: string;
}

export interface MigrationResult {
  applied: string[];
  versions: string[];
}

export async function verifyDatabaseIdentity(
  pool: Pool,
  target: DatabaseTarget,
  expectedUser: "futebas_app" | "futebas_migrator"
): Promise<void> {
  const result = await pool.query<{
    database_name: string;
    database_marker: string | null;
    current_user: string;
    is_superuser: boolean;
    can_create_database: boolean;
    can_create_roles: boolean;
    owner_name: string;
    owns_public_objects: boolean;
  }>(
    "SELECT current_database() AS database_name, shobj_description(d.oid, 'pg_database') AS database_marker, current_user, r.rolsuper AS is_superuser, r.rolcreatedb AS can_create_database, r.rolcreaterole AS can_create_roles, pg_get_userbyid(d.datdba) AS owner_name, EXISTS (SELECT 1 FROM pg_class AS c JOIN pg_namespace AS n ON n.oid = c.relnamespace JOIN pg_roles AS object_owner ON object_owner.oid = c.relowner WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f') AND object_owner.rolname = current_user) AS owns_public_objects FROM pg_database AS d JOIN pg_roles AS r ON r.rolname = current_user WHERE d.datname = current_database()"
  );
  const row = result.rows[0];
  if (
    !row ||
    row.database_name !== databaseName(target) ||
    row.database_marker !== databaseMarker(target) ||
    row.current_user !== expectedUser ||
    row.is_superuser ||
    row.can_create_database ||
    row.can_create_roles
  ) {
    throw new DatabaseIdentityError(
      "A conexão não aponta ao banco exclusivo e ao papel esperado para " + target + "."
    );
  }
  if (
    expectedUser === "futebas_migrator" &&
    row.owner_name !== "futebas_migrator"
  ) {
    throw new DatabaseIdentityError(
      "O papel de migrations precisa ser proprietário somente dos bancos do projeto."
    );
  }
  if (expectedUser === "futebas_app" && row.owner_name === row.current_user) {
    throw new DatabaseIdentityError(
      "O papel de runtime não pode ser proprietário do banco."
    );
  }
  if (expectedUser === "futebas_app" && row.owns_public_objects) {
    throw new DatabaseIdentityError(
      "O papel de runtime não pode ser proprietário de tabelas ou outros objetos públicos."
    );
  }
}

async function loadMigrationFiles(directory: string): Promise<MigrationFile[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isFile() && /^\d{4}_[a-z0-9_-]+\.sql$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  if (names.length === 0) {
    throw new Error("Nenhuma migration SQL versionada foi encontrada.");
  }

  const migrations: MigrationFile[] = [];
  for (const name of names) {
    const path = join(directory, name);
    const bytes = await readFile(path);
    migrations.push({
      version: basename(name, ".sql"),
      checksum: createHash("sha256").update(bytes).digest("hex"),
      sql: bytes.toString("utf8")
    });
  }
  return migrations;
}

async function rollback(client: PoolClient): Promise<void> {
  await client.query("ROLLBACK");
}

export async function runMigrations(
  pool: Pool,
  target: DatabaseTarget,
  directory: string
): Promise<MigrationResult> {
  await verifyDatabaseIdentity(pool, target, "futebas_migrator");
  const migrations = await loadMigrationFiles(directory);
  const client = await pool.connect();
  let transactionActive = false;
  let destroyClient = false;

  try {
    await client.query("BEGIN");
    transactionActive = true;
    await client.query("SELECT pg_advisory_xact_lock(1146442308, 4)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT clock_timestamp())"
    );
    const current = await client.query<AppliedMigration>(
      "SELECT version, checksum FROM schema_migrations ORDER BY version"
    );
    const knownVersions = new Set(migrations.map((migration) => migration.version));
    for (const applied of current.rows) {
      if (!knownVersions.has(applied.version)) {
        throw new Error(
          "O banco registra uma migration ausente dos arquivos locais: " +
            applied.version
        );
      }
    }

    const appliedVersions: string[] = [];
    for (const migration of migrations) {
      const prior = current.rows.find((row) => row.version === migration.version);
      if (prior) {
        if (prior.checksum !== migration.checksum) {
          throw new Error(
            "O checksum da migration aplicada diverge do arquivo " +
              migration.version +
              "."
          );
        }
        continue;
      }

      if (migration.version === "0087_catalog_monthly_payroll_projection") {
        // Its historical backfill runs before the new refresh function is installed.
        // Salary rows written by 0085 are still invisible to autoanalyze.
        await client.query(`ANALYZE catalog_world_player_base (source_sha256,projection_version,original_club_id,occurrence_id),
          catalog_initial_player_salary (source_sha256,occurrence_id), catalog_clubs (source_sha256,id)`);
      }
      await client.query(migration.sql);
      await client.query(
        "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
        [migration.version, migration.checksum]
      );
      appliedVersions.push(migration.version);
    }

    await client.query("COMMIT");
    transactionActive = false;
    return {
      applied: appliedVersions,
      versions: migrations.map((migration) => migration.version)
    };
  } catch (error) {
    if (transactionActive) {
      try {
        await rollback(client);
        transactionActive = false;
      } catch (rollbackError) {
        destroyClient = true;
        throw new AggregateError(
          [error, rollbackError],
          "A migration falhou e o rollback também falhou.",
          { cause: rollbackError }
        );
      }
    }
    throw error;
  } finally {
    client.release(destroyClient);
  }
}
