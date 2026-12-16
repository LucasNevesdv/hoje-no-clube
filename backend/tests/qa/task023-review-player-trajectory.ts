/** Direct stored-shape fixtures, NOT an assertion that future transfer/loan UI exists. */
import { strict as assert } from 'node:assert';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
import { createBackendComposition } from '../../src/shared/composition.js';
import { ImportCatalog } from '../../src/modules/catalog/application/use-cases/import-catalog.js';
import { validateCatalog } from '../../src/modules/catalog/domain/validate-catalog.js';
import { PostgresCatalogStore } from '../../src/modules/catalog/infrastructure/postgres/postgres-catalog-store.js';
import { PostgresIdentityReconciliationStore } from '../../src/modules/identity-reconciliation/infrastructure/postgres/postgres-identity-reconciliation-store.js';
import { PostgresWorldBasePreparation } from '../../src/modules/world-initialization/infrastructure/postgres/postgres-world-base-preparation.js';
import { makeSnapshot } from './task023-review-snapshot-fixture.js';
import { alignmentDefinition } from '../fixtures/catalog/alignment-definition.js';

assert.equal(process.env.QA_TASK023_WRITE_AUTH, 'isolated-5435');
for (const key of ['TEST_DATABASE_URL', 'TEST_MIGRATOR_DATABASE_URL']) {
  const url = new URL(process.env[key]!); assert.equal(url.hostname, '127.0.0.1'); assert.equal(url.port, '5435'); assert.equal(url.pathname, '/gestor_futebol_test');
}
const admin = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL });
const runtime = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
const app = createBackendComposition('test');
const report: { models: unknown[]; failure?: string } = { models: [] };
const clubA = 'alignment-0-0', clubB = 'alignment-0-1';
const player1 = 'player-alignment-0-0-0', player2 = 'player-alignment-0-0-1';
try {
  const identity = (await admin.query(`SELECT inet_server_port() AS port,pg_get_userbyid(datdba) AS owner,
    shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()`)).rows[0];
  assert.equal(identity.port, 5435); assert.equal(identity.owner, 'futebas_migrator'); assert.equal(identity.marker, 'futebas:task-004:test');
  await app.verifyRuntimeDatabase();
  const document = JSON.parse(await readFile('backend/tests/fixtures/catalog/catalog-alignment-v1.json', 'utf8'));
  document._fixture.variant = 'independent-task023-player-' + randomUUID();
  for (const country of document.paises) for (const division of country.divisoes) for (const club of division.clubes) {
    if (club.financeiro) { delete club.financeiro.televisao; delete club.financeiro.patrocinios_iniciais; }
    for (const player of club.jogadores) {
      player.financeiro.salario_mensal = [player1, player2].includes(player.id) ? 3100 : 0;
      if ([player1, player2].includes(player.id)) player.nome = 'Alex QA Homonym';
    }
  }
  // Freeze the complete variant before import, preparation, and save creation.
  const bytes = Buffer.from(JSON.stringify(document)), hash = createHash('sha256').update(bytes).digest('hex');
  const validated = validateCatalog(document);
  await new ImportCatalog(new PostgresCatalogStore(admin, runtime, false)).execute({ sourceSha256: hash,
    sourceFile: 'qa/task023-review-player-trajectory', sourceBytes: bytes.length, format: validated.document.formato }, validated.document, false);
  await new PostgresIdentityReconciliationStore(admin).initializeAssignments(hash);
  for (const [kind, year] of [['annual', 2027], ['crossed', 2026], ['crossed', 2027]] as const) {
    const definition = alignmentDefinition(kind, year);
    await admin.query('INSERT INTO catalog_alignment_editions(source_sha256,division_id,season_label,definition) VALUES($1,$2,$3,$4)',
      [hash, `fixture-division-${kind}`, definition.edition.seasonLabel, definition]);
  }
  await new PostgresWorldBasePreparation(admin).prepare(hash);
  const login = 'qa023_players_' + randomUUID().replaceAll('-', '');
  await app.authApplication.createInitialAccount(login, randomUUID() + randomUUID());
  const accountId = (await admin.query('SELECT account_id FROM account_credentials WHERE login_normalized=$1', [login])).rows[0].account_id as string;
  for (const model of [2, 1] as const) {
    const created = await app.savesApplication.create(accountId, randomUUID(), {
      managerName: 'Independent QA player trajectory ' + model, catalogVersion: hash, clubId: clubA, slotNumber: model,
    });
    const context = { accountId, saveId: created.save.id };
    for (let step = 0; step < 100; step += 1) if (!(await app.worldInitializationWorker.runStep({ saveId: context.saveId, batchSize: 500 })).claimed) break;
    if (model === 1) {
      await makeSnapshot(admin, context, hash);
      await admin.query('DELETE FROM save_world_player_contracts WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3', [accountId,context.saveId,player1]);
      await admin.query('UPDATE save_world_players SET club_id=NULL WHERE account_id=$1 AND save_id=$2 AND occurrence_id=$3', [accountId,context.saveId,player1]);
    } else {
      await admin.query(`INSERT INTO save_world_player_overrides(account_id,save_id,occurrence_id,club_override_present,club_id)
        VALUES($1,$2,$3,true,NULL)`, [accountId, context.saveId, player1]);
      await admin.query(`INSERT INTO save_world_player_contract_overrides(account_id,save_id,occurrence_id,state,club_id,years_remaining,monthly_salary_cents)
        VALUES($1,$2,$3,'released',NULL,NULL,NULL)`, [accountId, context.saveId, player1]);
    }
    for (const [term, club, start, end, monthly] of [
      ['initial-A', clubA, '2027-01-01', '2027-01-16', '310000'],
      ['transfer-B', clubB, '2027-01-16', '2027-02-01', '620000'],
      ['return-A', clubA, '2027-02-01', '2027-04-01', '930000'],
    ] as const) await admin.query(`INSERT INTO save_finance_salary_terms(account_id,save_id,term_id,kind,subject_id,subject_name,club_id,starts_on,ends_on,monthly_salary_cents,source_type,source_id)
      VALUES($1,$2,$3,'player',$4,'Alex QA Homonym',$5,$6,$7,$8,'qa.task023.trajectory',$3)`, [accountId, context.saveId, term, player1, club, start, end, monthly]);
    await admin.query(`INSERT INTO save_finance_salary_cuts(account_id,save_id,kind,subject_id,effective_on,source_type,source_id)
      VALUES($1,$2,'player',$3,'2027-03-10','qa.task023.trajectory','release')`, [accountId, context.saveId, player1]);
    await admin.query("UPDATE saves SET world_date='2027-03-10' WHERE account_id=$1 AND id=$2", [accountId, context.saveId]);
    await admin.query("UPDATE save_worlds SET world_date='2027-03-10' WHERE account_id=$1 AND save_id=$2", [accountId, context.saveId]);
    const read = async () => {
      const result = [];
      for (const [club, expected] of [[clubA, '5070000']] as const) {
        const before = (await admin.query('SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2', [accountId, context.saveId])).rows[0];
        const view = await app.financeApplication.overview(context, club);
        const annual = view!.projections!.find(row => row.end === '2027-12-31')!;
        assert.equal(annual.payablesCents, expected, `${model}:${club} contractual trajectory`);
        assert.equal(annual.contractedCents, (BigInt(view!.summary.cashCents) - BigInt(expected)).toString());
        assert.deepEqual((await admin.query('SELECT count(*)::int AS count FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2', [accountId, context.saveId])).rows[0], before);
        result.push({ club, cashCents: view!.summary.cashCents, annual });
      }
      return result;
    };
    const before = await read();
    for (let step = 0; step < 100; step += 1) {
      const result = await app.financeRecurringWorker.runStep({ saveId: context.saveId });
      assert.deepEqual(result.blocked ?? [], []); if (!result.claimed) break;
    }
    assert.deepEqual(await read(), before, 'Known contract materialization must not alter the forecast');
    const clubBPayroll = await admin.query(`SELECT sum(amount_cents)::text AS cents,count(*)::int AS count
      FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND source_type='salary.player'`, [accountId, context.saveId, clubB]);
    assert.equal(clubBPayroll.rows[0].cents, '320000');
    // New composition, same database state: equivalent to service reload for this query.
    const reopened = createBackendComposition('test');
    try { assert.equal((await reopened.financeApplication.overview(context, clubA))!.projections!.find(row => row.end === '2027-12-31')!.payablesCents, '5070000'); }
    finally { await reopened.close(); }
    report.models.push({ model, saveId: context.saveId, catalogVersion: hash, before, after: await read(), clubBMaterializedPayroll: clubBPayroll.rows[0],
      fixtureKind: 'Direct financial responsibility A→B→A→release; transfer/loan operational UI not asserted' });
  }
} catch (error) { report.failure = error instanceof Error ? error.stack : String(error); throw error; }
finally {
  await writeFile('docs/entregas/evidencias/TASK-023/revisao-2026-12-16/qa-final-player-trajectory.json', JSON.stringify(report, null, 2));
  await Promise.all([app.close(), admin.end(), runtime.end()]);
}
