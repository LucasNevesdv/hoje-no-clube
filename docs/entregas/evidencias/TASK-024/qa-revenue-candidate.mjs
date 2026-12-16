import process from 'node:process';
import pg from 'pg';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
try{
 const identity=(await pool.query(`SELECT current_database() db,current_user role,inet_server_port() port,(SELECT system_identifier::text FROM pg_control_system()) cluster,(SELECT count(*)::int FROM accounts) accounts,(SELECT count(*)::int FROM saves) saves`)).rows[0];
 if(identity.db!=='gestor_futebol_test'||identity.role!=='futebas_migrator'||identity.port!==5433||identity.cluster!=='7719575185206327136'||identity.accounts||identity.saves)throw Error('qa-gate');
 const rows=(await pool.query(`SELECT c.source_sha256,c.id,c.financial_data->'televisao' tv,c.financial_data->'patrocinios_iniciais' sponsor,
 count(p.id)::int players,COALESCE(sum((p.financial_data->>'salario_mensal')::numeric),0)::text salary
 FROM catalog_clubs c LEFT JOIN catalog_players p ON p.source_sha256=c.source_sha256 AND p.club_id=c.id
 WHERE c.source_sha256 IN ('54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c','d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987')
 GROUP BY c.source_sha256,c.id,c.financial_data HAVING COALESCE(sum((p.financial_data->>'salario_mensal')::numeric),0)=0 AND (c.financial_data ? 'televisao' OR c.financial_data ? 'patrocinios_iniciais') LIMIT 8`)).rows;
 process.stdout.write(JSON.stringify({identity,candidates:rows},null,2)+'\n');
}finally{await pool.end();}
