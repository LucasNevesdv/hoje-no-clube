import type { Pool } from "pg";
import {
  databaseMarker,
  databaseName,
  readProvisionDatabaseSettings,
  type DatabaseTarget
} from "../../../../shared/config/database-config.js";
import { createPostgresPool } from "./database-pool.js";

interface RoleRow {
  rolname: string;
  rolsuper: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  identity: string | null;
}

interface DatabaseRow {
  datname: string;
  owner_name: string;
  identity: string | null;
}

interface ExistingDatabase {
  database: DatabaseRow;
  adopt: boolean;
}

const roles = [
  {
    name: "futebas_migrator",
    marker: "futebas:task-004:migrator",
    passwordSetting: "migratorPassword" as const
  },
  {
    name: "futebas_app",
    marker: "futebas:task-004:runtime",
    passwordSetting: "runtimePassword" as const
  }
] as const;

function sqlLiteral(value: string): string {
  return "'" + value.replace(/'/g, "''") + "'";
}

async function findRole(pool: Pool, name: string): Promise<RoleRow | undefined> {
  const result = await pool.query<RoleRow>(
    "SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, shobj_description(oid, 'pg_authid') AS identity FROM pg_roles WHERE rolname = $1",
    [name]
  );
  return result.rows[0];
}

async function findDatabase(pool: Pool, name: string): Promise<DatabaseRow | undefined> {
  const result = await pool.query<DatabaseRow>(
    "SELECT datname, pg_get_userbyid(datdba) AS owner_name, shobj_description(oid, 'pg_database') AS identity FROM pg_database WHERE datname = $1",
    [name]
  );
  return result.rows[0];
}

async function databaseIsEmpty(adminUrl: string, databaseNameValue: string): Promise<boolean> {
  const url = new URL(adminUrl);
  url.pathname = "/" + databaseNameValue;
  const pool = createPostgresPool(url.toString(), 1);
  try {
    const result = await pool.query<{
      has_custom_schema: boolean;
      has_relations: boolean;
      has_routines: boolean;
      has_extensions: boolean;
      has_custom_types: boolean;
    }>(
      "SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'public') AND nspname !~ '^pg_') AS has_custom_schema, EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_' AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')) AS has_relations, EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_') AS has_routines, EXISTS (SELECT 1 FROM pg_extension WHERE extname <> 'plpgsql') AS has_extensions, EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_' AND t.typtype <> 'p') AS has_custom_types"
    );
    const state = result.rows[0];
    return Boolean(
      state &&
        !state.has_custom_schema &&
        !state.has_relations &&
        !state.has_routines &&
        !state.has_extensions &&
        !state.has_custom_types
    );
  } finally {
    await pool.end();
  }
}

export async function provisionProjectDatabases(
  pool: Pool,
  options: { adoptEmptyPrecreatedDatabases?: boolean } = {}
): Promise<void> {
  const settings = readProvisionDatabaseSettings();
  const capabilities = await pool.query<{
    current_user: string;
    rolsuper: boolean;
    rolcreatedb: boolean;
    rolcreaterole: boolean;
  }>(
    "SELECT current_user, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user"
  );
  const admin = capabilities.rows[0];
  if (!admin || (!admin.rolsuper && (!admin.rolcreatedb || !admin.rolcreaterole))) {
    throw new Error(
      "DATABASE_ADMIN_URL precisa usar um papel autorizado a criar papéis e bancos de dados."
    );
  }

  const targets: DatabaseTarget[] = ["development", "test"];
  const existingDatabases = new Map<string, ExistingDatabase>();
  for (const target of targets) {
    const name = databaseName(target);
    const existing = await findDatabase(pool, name);
    if (!existing) {
      continue;
    }
    if (
      existing.identity === databaseMarker(target) &&
      existing.owner_name === "futebas_migrator"
    ) {
      existingDatabases.set(name, { database: existing, adopt: false });
      continue;
    }

    const mayAdopt =
      options.adoptEmptyPrecreatedDatabases === true &&
      existing.identity === null &&
      existing.owner_name === admin.current_user;
    if (!mayAdopt) {
      throw new Error(
        "O banco " +
          name +
          " existe sem o marcador esperado; ele não foi alterado. Use a opção de adoção apenas após confirmar que foi criado para este projeto e está vazio."
      );
    }
    if (!(await databaseIsEmpty(settings.adminUrl, name))) {
      throw new Error(
        "O banco " + name + " contém objetos; a adoção foi recusada sem alterá-lo."
      );
    }
    existingDatabases.set(name, { database: existing, adopt: true });
  }

  for (const role of roles) {
    const existing = await findRole(pool, role.name);
    if (existing && existing.identity !== role.marker) {
      throw new Error(
        "O papel PostgreSQL " +
          role.name +
          " existe sem o marcador esperado; nenhum papel nem banco foi alterado."
      );
    }
  }

  for (const role of roles) {
    const existing = await findRole(pool, role.name);
    const password = settings[role.passwordSetting];
    const passwordClause = password ? " PASSWORD " + sqlLiteral(password) : "";
    if (existing) {
      await pool.query(
        "ALTER ROLE " +
          role.name +
          " WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE" +
          passwordClause
      );
    } else {
      await pool.query(
        "CREATE ROLE " +
          role.name +
          " WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE" +
          passwordClause
      );
    }
    await pool.query("COMMENT ON ROLE " + role.name + " IS " + sqlLiteral(role.marker));
  }

  for (const target of targets) {
    const name = databaseName(target);
    const existing = existingDatabases.get(name);
    if (!existing) {
      await pool.query(
        "CREATE DATABASE " + name + " OWNER futebas_migrator ENCODING 'UTF8'"
      );
      await pool.query("COMMENT ON DATABASE " + name + " IS " + sqlLiteral(databaseMarker(target)));
    } else if (existing.adopt) {
      await pool.query("ALTER DATABASE " + name + " OWNER TO futebas_migrator");
      await pool.query("COMMENT ON DATABASE " + name + " IS " + sqlLiteral(databaseMarker(target)));
    }
    await pool.query("GRANT CONNECT ON DATABASE " + name + " TO futebas_app");
  }
}
