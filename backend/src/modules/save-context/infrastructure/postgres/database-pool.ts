import { Pool } from "pg";

export function createPostgresPool(connectionString: string, max = 10): Pool {
  const profileName = process.env.FUTEBAS_QA_PROFILE_APPNAME;
  const target = new URL(connectionString);
  if ((profileName || process.env.FUTEBAS_QA_AUTO_EXPLAIN === '1') &&
      (profileName && !/^task024-(e0|e1|e2|e3|e4)-[a-z0-9-]{1,40}$/.test(profileName) ||
      target.hostname !== '127.0.0.1' || target.port !== '5433' ||
      decodeURIComponent(target.pathname) !== '/gestor_futebol_test')) {
    throw new Error('QA diagnostics require the isolated test database');
  }
  return new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    application_name: profileName ?? "gestor-de-futebol"
  });
}
