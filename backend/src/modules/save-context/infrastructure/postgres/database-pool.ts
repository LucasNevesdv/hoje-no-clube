import { Pool } from "pg";

export function createPostgresPool(connectionString: string, max = 10): Pool {
  const profileName = process.env.FUTEBAS_QA_PROFILE_APPNAME;
  const target = new URL(connectionString);
  if (profileName && (!/^task024-e0-[a-z0-9-]{1,40}$/.test(profileName) ||
      target.hostname !== '127.0.0.1' || target.port !== '5433' ||
      decodeURIComponent(target.pathname) !== '/gestor_futebol_test')) {
    throw new Error('QA profile application name requires the isolated test database');
  }
  return new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    application_name: profileName ?? "gestor-de-futebol"
  });
}
