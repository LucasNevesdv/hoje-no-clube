import pg from 'pg';
import {performance} from 'node:perf_hooks';
import {catalogMoneyCents} from '../../../../../backend/src/modules/finance/domain/recurring-contracts.ts';
const u=new URL(process.env.TEST_MIGRATOR_DATABASE_URL);
if(u.hostname!=='127.0.0.1'||u.port!=='5433'||u.pathname!=='/gestor_futebol_test')throw Error('Unsafe QA target');
const c=new pg.Client({connectionString:u.toString()});
try{
 await c.connect();
 const values=(await c.query(`SELECT financial_data->>'salario_mensal' salary FROM catalog_players
  WHERE source_sha256=$1 AND club_id IS NOT NULL`,
 ['d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'])).rows.map(x=>x.salary);
 const samples=[];
 for(const cached of [false,true,true,false]){
  const memo=new Map();let checksum=0;const start=performance.now();
  for(const value of values){let cents=cached?memo.get(value):undefined;
   if(cents===undefined){cents=catalogMoneyCents(value);if(cached)memo.set(value,cents);}
   checksum+=cents.length;}
  samples.push({cached,ms:performance.now()-start,checksum,distinct:memo.size});
 }
 console.log(JSON.stringify({rows:values.length,samples}));
}finally{await c.end();}
