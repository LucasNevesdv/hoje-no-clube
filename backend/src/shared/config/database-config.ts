export type DatabaseTarget = "development" | "test";

export interface ProvisionDatabaseSettings {
  adminUrl: string;
  runtimePassword: string | undefined;
  migratorPassword: string | undefined;
}

export interface TestDatabaseSettings {
  runtimeUrl: string;
  migratorUrl: string;
}

interface TargetDefinition {
  databaseName: string;
  runtimeKey: string;
  migratorKey: string;
  marker: string;
}

interface ParsedConnection {
  value: string;
  url: URL;
}

const targetDefinitions: Record<DatabaseTarget, TargetDefinition> = {
  development: {
    databaseName: "gestor_futebol_dev",
    runtimeKey: "DATABASE_URL",
    migratorKey: "MIGRATOR_DATABASE_URL",
    marker: "futebas:task-004:development"
  },
  test: {
    databaseName: "gestor_futebol_test",
    runtimeKey: "TEST_DATABASE_URL",
    migratorKey: "TEST_MIGRATOR_DATABASE_URL",
    marker: "futebas:task-004:test"
  }
};

function readSecret(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key]?.trim();
  if (!value) {
    return undefined;
  }
  if (/SUBSTITUA|CHANGE[_-]?ME/i.test(value)) {
    throw new Error("Substitua o valor de exemplo da variável " + key + ".");
  }
  return value;
}

function connection(
  env: NodeJS.ProcessEnv,
  key: string,
  expectedDatabase: string,
  expectedUser: string
): ParsedConnection {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error("A variável " + key + " é obrigatória para esta operação.");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("A variável " + key + " precisa ser uma URL PostgreSQL válida.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("A variável " + key + " precisa usar o protocolo PostgreSQL.");
  }
  if (decodeURIComponent(url.pathname.slice(1)) !== expectedDatabase) {
    throw new Error(key + " precisa apontar exclusivamente para " + expectedDatabase + ".");
  }
  if (!url.hostname || decodeURIComponent(url.username) !== expectedUser) {
    throw new Error(key + " precisa usar o host local e o papel " + expectedUser + ".");
  }
  if (/SUBSTITUA|CHANGE[_-]?ME/i.test(decodeURIComponent(url.password))) {
    throw new Error("Substitua o placeholder de senha da variável " + key + ".");
  }
  return { value, url };
}

function readRoleSecret(
  env: NodeJS.ProcessEnv,
  connection: ParsedConnection,
  key: string,
  urlKey: string
): string | undefined {
  const secret = readSecret(env, key);
  if (decodeURIComponent(connection.url.password) !== (secret ?? "")) {
    throw new Error(
      "A senha codificada em " + urlKey + " precisa corresponder à variável " + key + "."
    );
  }
  return secret;
}

function assertSameServer(connections: ParsedConnection[]): void {
  const [first, ...rest] = connections;
  if (
    rest.some(
      ({ url }) =>
        url.protocol !== first?.url.protocol ||
        url.hostname !== first?.url.hostname ||
        url.port !== first?.url.port
    )
  ) {
    throw new Error("As conexões PostgreSQL do projeto precisam usar o mesmo host e porta.");
  }
}

export function databaseMarker(target: DatabaseTarget): string {
  return targetDefinitions[target].marker;
}

export function databaseName(target: DatabaseTarget): string {
  return targetDefinitions[target].databaseName;
}

export function readRuntimeDatabaseUrl(
  target: DatabaseTarget = "development",
  env: NodeJS.ProcessEnv = process.env
): string {
  const definition = targetDefinitions[target];
  const runtime = connection(env, definition.runtimeKey, definition.databaseName, "futebas_app");
  readRoleSecret(env, runtime, "FUTEBAS_RUNTIME_PASSWORD", definition.runtimeKey);
  return runtime.value;
}

export function readMigratorDatabaseUrl(
  target: DatabaseTarget,
  env: NodeJS.ProcessEnv = process.env
): string {
  const definition = targetDefinitions[target];
  const migrator = connection(env, definition.migratorKey, definition.databaseName, "futebas_migrator");
  readRoleSecret(env, migrator, "FUTEBAS_MIGRATOR_PASSWORD", definition.migratorKey);
  return migrator.value;
}

export function readTestDatabaseSettings(
  env: NodeJS.ProcessEnv = process.env
): TestDatabaseSettings {
  const definition = targetDefinitions.test;
  const runtime = connection(env, definition.runtimeKey, definition.databaseName, "futebas_app");
  const migrator = connection(env, definition.migratorKey, definition.databaseName, "futebas_migrator");
  readRoleSecret(env, runtime, "FUTEBAS_RUNTIME_PASSWORD", definition.runtimeKey);
  readRoleSecret(env, migrator, "FUTEBAS_MIGRATOR_PASSWORD", definition.migratorKey);
  assertSameServer([runtime, migrator]);
  return { runtimeUrl: runtime.value, migratorUrl: migrator.value };
}

export function readProvisionDatabaseSettings(
  env: NodeJS.ProcessEnv = process.env
): ProvisionDatabaseSettings {
  const admin = connection(env, "DATABASE_ADMIN_URL", "postgres", "postgres");
  const connections = [admin];
  const runtime = {} as Record<DatabaseTarget, ParsedConnection>;
  const migrator = {} as Record<DatabaseTarget, ParsedConnection>;
  for (const target of ["development", "test"] as const) {
    const definition = targetDefinitions[target];
    runtime[target] = connection(env, definition.runtimeKey, definition.databaseName, "futebas_app");
    migrator[target] = connection(env, definition.migratorKey, definition.databaseName, "futebas_migrator");
    connections.push(runtime[target], migrator[target]);
  }
  const runtimePassword = readRoleSecret(
    env,
    runtime.development,
    "FUTEBAS_RUNTIME_PASSWORD",
    "DATABASE_URL"
  );
  readRoleSecret(env, runtime.test, "FUTEBAS_RUNTIME_PASSWORD", "TEST_DATABASE_URL");
  const migratorPassword = readRoleSecret(
    env,
    migrator.development,
    "FUTEBAS_MIGRATOR_PASSWORD",
    "MIGRATOR_DATABASE_URL"
  );
  readRoleSecret(
    env,
    migrator.test,
    "FUTEBAS_MIGRATOR_PASSWORD",
    "TEST_MIGRATOR_DATABASE_URL"
  );
  assertSameServer(connections);
  return { adminUrl: admin.value, runtimePassword, migratorPassword };
}
