import { writeFile } from "node:fs/promises";
import console from "node:console";
import pg from "pg";

const connectionString = "postgres://futebas_migrator@127.0.0.1:5435/gestor_futebol_test";
const pool = new pg.Pool({ connectionString, max: 1 });
try {
  const result = await pool.query(`SELECT
    (SELECT system_identifier::text FROM pg_control_system()) cluster,
    current_database() db, inet_server_port() port,
    (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()) owner,
    (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) marker,
    (SELECT count(*)::int FROM accounts) accounts,
    (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies,
    (SELECT md5(coalesce(string_agg(row_to_json(s)::text,'|' ORDER BY s.id),'')) FROM saves s) saves_digest,
    (SELECT md5(coalesce(string_agg(row_to_json(w)::text,'|' ORDER BY w.save_id),'')) FROM save_worlds w) worlds_digest,
    (SELECT md5(coalesce(string_agg(row_to_json(c)::text,'|' ORDER BY c.id),'')) FROM save_recovery_copies c) copies_digest,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') players,
    (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') clubs,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') matches`);
  const identity = result.rows[0];
  if (identity.cluster !== "7719734598140723716" || identity.db !== "gestor_futebol_test" ||
      identity.port !== 5435 || identity.owner !== "futebas_migrator" || identity.marker !== "futebas:task-004:test") {
    throw new Error("QA5435 postflight identity mismatch");
  }
  await writeFile("docs/entregas/evidencias/TASK-024/revisao-pc2-2026-12-19/official-after-annual-2026-12-19/postflight.json",
    JSON.stringify({ at: new Date().toISOString(), ...identity }, null, 2), { flag: "wx" });
  console.log(JSON.stringify(identity));
} finally { await pool.end(); }
