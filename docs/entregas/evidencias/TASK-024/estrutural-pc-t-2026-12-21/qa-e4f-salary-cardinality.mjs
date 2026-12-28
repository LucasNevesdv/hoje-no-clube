import pg from 'pg';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw Error('Unsafe QA target');
const c=new pg.Client({connectionString:u.toString()});
try{
 await c.connect();
 const r=await c.query(`SELECT count(*)::int rows,
   count(DISTINCT financial_data->>'salario_mensal')::int distinct_salaries,
   count(*) FILTER (WHERE financial_data->>'salario_mensal' IS NULL)::int null_salaries
   FROM catalog_players WHERE source_sha256=$1`,
   ['d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987']);
 console.log(JSON.stringify(r.rows[0]));
}finally{await c.end();}
