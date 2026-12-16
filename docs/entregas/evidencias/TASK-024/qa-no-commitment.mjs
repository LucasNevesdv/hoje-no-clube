import process from 'node:process';
import {Buffer} from 'node:buffer';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import pg from 'pg';
import {createBackendComposition} from '../../../../backend/src/shared/composition.ts';
import {ImportCatalog} from '../../../../backend/src/modules/catalog/application/use-cases/import-catalog.ts';
import {validateCatalog} from '../../../../backend/src/modules/catalog/domain/validate-catalog.ts';
import {PostgresCatalogStore} from '../../../../backend/src/modules/catalog/infrastructure/postgres/postgres-catalog-store.ts';
import {PostgresIdentityReconciliationStore} from '../../../../backend/src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.ts';
import {PostgresWorldBasePreparation} from '../../../../backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.ts';

const fixture='54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c';
const official='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987';
const club='fixture-club-northvale';
const db=new pg.Pool({connectionString:process.env.TEST_MIGRATOR_DATABASE_URL,max:2});
const app=createBackendComposition('test');
const report={at:new Date().toISOString(),checks:[]};let accountId,variant;
function check(ok,label,detail={}){report.checks.push({label,passed:Boolean(ok),...detail});if(!ok)throw Error(label);}
async function counts(){return(await db.query(`SELECT (SELECT count(*)::int FROM accounts) accounts,
 (SELECT count(*)::int FROM saves) saves,(SELECT count(*)::int FROM save_recovery_copies) copies,
 (SELECT source_sha256 FROM catalog_import_versions WHERE is_active) active,
 (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) official_players,
 (SELECT count(*)::int FROM schema_migrations) migrations`,[official])).rows[0];}
try{
 const identity=(await db.query(`SELECT current_database() db,current_user role,inet_server_port() port,
 (SELECT system_identifier::text FROM pg_control_system()) cluster`)).rows[0];
 check(identity.db==='gestor_futebol_test'&&identity.role==='futebas_migrator'&&identity.port===5433&&
  identity.cluster==='7719575185206327136','qa-identity',identity);
 report.before=await counts();check(report.before.accounts===0&&report.before.saves===0&&report.before.copies===0&&
  report.before.active===fixture&&report.before.official_players===78405&&report.before.migrations===29,'qa-before',report.before);
 const document=JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-small-v1.json','utf8'));
 document._fixture={...document._fixture,variant:'qa024-no-commitment-'+randomUUID()};
 const selected=document.paises.flatMap(x=>x.divisoes).flatMap(x=>x.clubes).find(x=>x.id===club);
 check(Boolean(selected),'fixture-club-found');
 selected.jogadores=[];delete selected.financeiro.televisao;
 selected.financeiro.patrocinios_iniciais=[];
 const bytes=Buffer.from(JSON.stringify(document));variant=createHash('sha256').update(bytes).digest('hex');
 const validated=validateCatalog(document);
 await new ImportCatalog(new PostgresCatalogStore(db,db,false)).execute({
  sourceSha256:variant,sourceFile:'qa/task024-no-commitment',sourceBytes:bytes.length,
  format:validated.document.formato},validated.document,false);
 await new PostgresIdentityReconciliationStore(db).initializeAssignments(variant);
 await db.query(`INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition)
 SELECT $1,division_id,season_label,definition FROM catalog_alignment_editions WHERE source_sha256=$2`,[variant,fixture]);
 await new PostgresWorldBasePreparation(db).prepare(variant);
 const login=`qa_no_commitment_${randomUUID().replaceAll('-','')}`;
 await app.authApplication.createInitialAccount(login,`${randomBytes(24).toString('base64url')}A7!`);
 accountId=(await db.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1',[login])).rows[0].account_id;
 const created=await app.savesApplication.create(accountId,randomUUID(),{managerName:'QA No Commitment',
  catalogVersion:variant,clubId:club,slotNumber:1});
 const context={accountId,saveId:created.save.id};
 for(let i=0;i<80;i++){if((await app.savesApplication.get(context))?.status==='ready')break;
  await app.worldInitializationWorker.runStep({saveId:context.saveId});}
 check((await app.savesApplication.get(context))?.status==='ready','save-ready');
 const state=await app.worldAdvance.state(context),roster=await app.worldStateReader.getRoster(context,club);
 const persisted=(await db.query(`SELECT
  (SELECT count(*)::int FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2) obligations,
  (SELECT count(*)::int FROM save_finance_salary_terms WHERE account_id=$1 AND save_id=$2) terms,
  (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$3 AND
   (home_club_id=$4 OR away_club_id=$4)) matches`,[accountId,context.saveId,variant,club])).rows[0];
 report.initial={worldDate:state.worldDate,nextCommitment:state.nextCommitment,nextMatch:state.nextMatch,
  roster:roster.players.length,persisted};
 check(roster.players.length===0&&state.nextCommitment===null&&state.nextMatch===null&&
  persisted.obligations===0&&persisted.terms===0&&persisted.matches===0,
  'genuine-empty-agenda-no-salary-revenue-match-or-contract',report.initial);
 const key=randomUUID(),first=await app.worldAdvance.request(context,key,BigInt(state.revision));
 const after=await app.worldAdvance.state(context);
 const replay=await app.worldAdvance.request(context,key,BigInt(state.revision));
 report.result={first,replay,after:{date:after.worldDate,revision:after.revision,job:after.job,
  nextCommitment:after.nextCommitment}};
 check(first.noCommitment===true&&!first.job&&first.alertsUpdated===false&&
  after.worldDate===state.worldDate&&after.revision===state.revision&&after.job===null,
  'continue-no-op-without-fabricated-day-or-job',report.result);
 check(replay.replayed===true&&replay.noCommitment===true&&!replay.job,
  'same-key-empty-agenda-replay-stable',report.result);
}catch(error){report.error={name:error?.name,message:error?.message};process.exitCode=1;}
finally{try{if(accountId)await db.query('DELETE FROM accounts WHERE id=$1',[accountId]);
 if(variant){const owned=(await db.query(`SELECT source_file,is_active FROM catalog_import_versions
  WHERE source_sha256=$1`,[variant])).rows[0];
  if(!owned||owned.source_file!=='qa/task024-no-commitment'||owned.is_active||
   variant===fixture||variant===official){report.cleanupError={message:'variant-cleanup-gate'};process.exitCode=1;}
  else{const client=await db.connect();try{await client.query('BEGIN');
  for(const table of ['catalog_world_match_templates','catalog_world_edition_templates','catalog_world_calendar_templates',
   'catalog_world_player_base','catalog_world_club_base','catalog_world_base_versions','catalog_alignment_editions',
   'catalog_players','catalog_import_versions'])await client.query(`DELETE FROM ${table} WHERE source_sha256=$1`,[variant]);
  await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');
   report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;
  }finally{client.release();}}}
 report.after=await counts();report.variantRemaining=variant?(await db.query(`SELECT count(*)::int n
 FROM catalog_import_versions WHERE source_sha256=$1`,[variant])).rows[0].n:0;
 report.cleanupPassed=!report.cleanupError&&report.after.accounts===0&&report.after.saves===0&&report.after.copies===0&&
  report.after.active===fixture&&report.after.official_players===78405&&report.after.migrations===29&&
  report.variantRemaining===0;if(!report.cleanupPassed)process.exitCode=1;
 }catch(error){report.cleanupError={name:error?.name,message:error?.message};process.exitCode=1;}
 await writeFile('docs/entregas/evidencias/TASK-024/qa-no-commitment.json',JSON.stringify(report,null,2)+'\n');
 await app.close();await db.end();}
