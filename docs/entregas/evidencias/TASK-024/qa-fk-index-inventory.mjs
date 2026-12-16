import pg from 'pg';
import process from 'node:process';
const pool=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
try{
  const {rows:relations}=await pool.query(`SELECT conrelid::regclass::text AS child,confrelid::regclass::text AS parent,conname,
    pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE contype='f' AND
    (conrelid::regclass::text LIKE 'save_finance_%' OR confrelid::regclass::text IN ('events','command_receipts','saves'))
    ORDER BY child,parent,conname`);
  const {rows:indexes}=await pool.query(`SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND
    (tablename LIKE 'save_finance_%' OR tablename IN ('events','command_receipts','saves')) ORDER BY tablename,indexname`);
  process.stdout.write(JSON.stringify({relations,indexes},null,2));
}finally{await pool.end();}
