import { spawnSync } from "node:child_process";
import process from "node:process";
import { URL } from "node:url";

const port = process.env.OFFICIAL_QA_PORT ?? "5435";
const runtimePassword = process.env.FUTEBAS_RUNTIME_PASSWORD ?? "";
const migratorPassword = process.env.FUTEBAS_MIGRATOR_PASSWORD ?? "";
const url = (role, password, database) => {
  const parsed = new URL(`postgres://${role}@127.0.0.1:${port}/${database}`);
  parsed.password = password;
  return parsed.toString();
};

Object.assign(process.env, {
  TEST_DATABASE_URL: url("futebas_app", runtimePassword, "gestor_futebol_test"),
  TEST_MIGRATOR_DATABASE_URL: url("futebas_migrator", migratorPassword, "gestor_futebol_test"),
  DATABASE_URL: url("futebas_app", runtimePassword, "gestor_futebol_dev"),
  MIGRATOR_DATABASE_URL: url("futebas_migrator", migratorPassword, "gestor_futebol_dev"),
  DATABASE_ADMIN_URL: url("postgres", "", "postgres")
});

const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--config", "vitest.official.config.ts"], {
  cwd: process.cwd(),
  env: process.env,
  stdio: "inherit",
  windowsHide: true
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
