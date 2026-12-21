import pg from 'pg';
import {writeFile} from 'node:fs/promises';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test'||u.username!=='futebas_migrator')throw Error('Unsafe QA target');
const c=new pg.Client({connectionString:u.toString()});
const source='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const prefix=`SELECT b.occurrence_id,b.original_club_id AS club_id,
 CASE WHEN COALESCE(po.club_override_present,false) THEN po.club_id ELSE b.original_club_id END AS current_club_id,
 p.name,p.contract_data,NULL::smallint AS years_remaining,
 COALESCE(po.club_override_present,false) AS club_override_present,NULL::text AS monthly_salary_cents,
 NULL::text AS assignment_kind,p.financial_data->>'salario_mensal' AS initial_salary,
 co.state AS override_state,co.club_id AS contract_override_club_id
 FROM catalog_world_player_base b JOIN catalog_players p
 ON p.source_sha256=b.source_sha256 AND p.id=b.occurrence_id
 LEFT JOIN save_world_player_overrides po
 ON po.account_id=$1 AND po.save_id=$2 AND po.occurrence_id=b.occurrence_id
 LEFT JOIN save_world_player_contract_overrides co
 ON co.account_id=$1 AND co.save_id=$2 AND co.occurrence_id=b.occurrence_id
 WHERE b.source_sha256=$3 AND b.projection_version=$4 AND `;
const original=prefix+`b.occurrence_id IN (
 SELECT occurrence_id FROM catalog_world_player_base
 WHERE source_sha256=$3 AND projection_version=$4 AND original_club_id=ANY($5::text[])
 UNION SELECT occurrence_id FROM save_world_player_overrides
 WHERE account_id=$1 AND save_id=$2 AND club_override_present AND club_id=ANY($5::text[]))
 ORDER BY b.occurrence_id`;
const candidate=prefix+`(b.original_club_id=ANY($5::text[]) OR
 (po.club_override_present AND po.club_id=ANY($5::text[]))) ORDER BY b.occurrence_id`;
const report={at:new Date().toISOString(),arms:[]};
try{
 await c.connect();
 const id=(await c.query(`SELECT current_database() db,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster,
 (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) marker`)).rows[0];
 if(id.db!=='gestor_futebol_test'||id.port!==5433||id.cluster!=='7719575185206327136'||id.marker!=='futebas:task-004:test')throw Error('QA identity mismatch');
 report.identity=id;
 const clubs=(await c.query(`SELECT id FROM catalog_clubs WHERE source_sha256=$1`,[source])).rows.map(row=>row.id);
 const params=['00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',source,1,clubs];
 for(const [name,sql] of [['original',original],['candidate',candidate],['candidate',candidate],['original',original]]){
  const r=await c.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '+sql,params);
  const plan=r.rows[0]['QUERY PLAN'][0];
  report.arms.push({name,planningMs:plan['Planning Time'],executionMs:plan['Execution Time'],rows:plan.Plan['Actual Rows'],plan});
 }
 await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/qa-e4e-contract-player-plan.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report.arms.map(({name,planningMs,executionMs,rows})=>({name,planningMs,executionMs,rows}))));
}finally{await c.end();}
