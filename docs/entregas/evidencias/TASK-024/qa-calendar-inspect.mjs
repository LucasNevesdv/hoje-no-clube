import process from 'node:process';
import pg from 'pg';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:1});
const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const rows=(await db.query(`SELECT home_club_id,away_club_id,match_date::text FROM catalog_world_match_templates
 WHERE source_sha256=$1 AND match_date<='2028-03-01' ORDER BY match_date,home_club_id`,[fixture])).rows;
process.stdout.write(JSON.stringify(rows)+'\n');await db.end();
