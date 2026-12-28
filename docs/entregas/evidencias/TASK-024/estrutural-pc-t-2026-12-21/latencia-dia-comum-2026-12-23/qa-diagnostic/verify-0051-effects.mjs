import { readFile, writeFile } from 'node:fs/promises';

const evidencePath = new URL('./migration-0051-checksum.json', import.meta.url);
const raw = await readFile(evidencePath, 'utf8');
const evidence = JSON.parse(raw.replace(/^\uFEFF/, ''));
const state = evidence.identity;
const expectedFunctionNames = [
  'initialize_controlled_club_history', 'initialize_current_club', 'protect_controlled_club_history',
  'stamp_ai_payroll_group', 'stamp_ai_revenue_group', 'validate_ai_group_batch', 'validate_current_club_history',
];
const functions = Object.fromEntries(state.functionSettings.map(row => [row.name, row]));
const functionBodyComparison = JSON.parse((await readFile(new URL('./migration-0051-ddl-compare.json', import.meta.url), 'utf8')).replace(/^\uFEFF/, ''));
const expectedTriggers = {
  current_club_initial: { table: 'saves', fn: 'initialize_current_club', timing: 'BEFORE', events: ['INSERT', 'UPDATE OF club_id'] },
  controlled_club_origin: { table: 'save_worlds', fn: 'initialize_controlled_club_history', timing: 'AFTER', events: ['INSERT'] },
  controlled_club_history_immutable: { table: 'save_controlled_club_history', fn: 'protect_controlled_club_history', timing: 'BEFORE', events: ['DELETE', 'UPDATE'] },
  saves_current_club_history_valid: { table: 'saves', fn: 'validate_current_club_history', timing: 'AFTER', events: ['INSERT', 'UPDATE OF current_club_id, control_epoch'], deferrable: true },
};
const triggerMap = Object.fromEntries(state.triggers.map(row => [row.name, row]));
const triggerResults = Object.entries(expectedTriggers).map(([name, expected]) => {
  const row = triggerMap[name];
  const normalized = (row?.definition ?? '').toLowerCase().replaceAll('public.', '').replaceAll(/\s+/g, ' ');
  const fnMatches = normalized.includes(`execute function ${expected.fn}()`);
  const tableMatches = normalized.includes(`on ${expected.table} `);
  const timingMatches = normalized.includes(` ${expected.timing.toLowerCase()} `) || normalized.startsWith(`create constraint trigger ${name} ${expected.timing.toLowerCase()} `);
  const deferrabilityMatches = !expected.deferrable || normalized.includes('deferrable initially deferred');
  const eventMatches = name === 'controlled_club_history_immutable'
    ? normalized.includes('before delete or update')
    : name === 'saves_current_club_history_valid'
      ? normalized.includes('after insert or update of current_club_id, control_epoch')
      : expected.events.every(event => normalized.includes(event.toLowerCase()));
  return { name, present: !!row, fnMatches, tableMatches, timingMatches, deferrabilityMatches, eventMatches,
    passed: !!row && fnMatches && tableMatches && timingMatches && deferrabilityMatches && eventMatches };
});

const expectedConstraints = {
  saves_control_epoch_check: { table: 'saves', definition: 'CHECK ((control_epoch >= 0))' },
  saves_control_epoch_not_null: { table: 'saves', definition: 'NOT NULL control_epoch' },
  saves_current_club_catalog_fkey: { table: 'saves', definition: 'FOREIGN KEY (catalog_version_sha256, current_club_id) REFERENCES catalog_clubs(source_sha256, id) ON DELETE RESTRICT' },
  save_controlled_club_history_pkey: { table: 'save_controlled_club_history', definition: 'PRIMARY KEY (account_id, save_id, epoch)' },
  save_controlled_club_history_account_id_save_id_fkey: { table: 'save_controlled_club_history', definition: 'FOREIGN KEY (account_id, save_id) REFERENCES saves(account_id, id) ON DELETE CASCADE' },
  save_controlled_club_history_account_id_save_id_command_id_fkey: { table: 'save_controlled_club_history', definition: 'FOREIGN KEY (account_id, save_id, command_id) REFERENCES command_receipts(account_id, save_id, command_id) DEFERRABLE INITIALLY DEFERRED' },
  save_controlled_club_history_check: { table: 'save_controlled_club_history', definition: 'CHECK (((epoch = 0) = (command_id IS NULL)))' },
  save_controlled_club_history_epoch_check: { table: 'save_controlled_club_history', definition: 'CHECK ((epoch >= 0))' },
  save_controlled_club_history_account_id_not_null: { table: 'save_controlled_club_history', definition: 'NOT NULL account_id' },
  save_controlled_club_history_save_id_not_null: { table: 'save_controlled_club_history', definition: 'NOT NULL save_id' },
  save_controlled_club_history_epoch_not_null: { table: 'save_controlled_club_history', definition: 'NOT NULL epoch' },
  save_controlled_club_history_club_id_not_null: { table: 'save_controlled_club_history', definition: 'NOT NULL club_id' },
  save_controlled_club_history_effective_game_date_not_null: { table: 'save_controlled_club_history', definition: 'NOT NULL effective_game_date' },
  ai_payroll_group_control_epoch_fkey: { table: 'save_finance_ai_payroll_groups', definition: 'FOREIGN KEY (account_id, save_id, control_epoch) REFERENCES save_controlled_club_history(account_id, save_id, epoch) DEFERRABLE INITIALLY DEFERRED' },
  ai_revenue_group_control_epoch_fkey: { table: 'save_finance_ai_revenue_groups', definition: 'FOREIGN KEY (account_id, save_id, control_epoch) REFERENCES save_controlled_club_history(account_id, save_id, epoch) DEFERRABLE INITIALLY DEFERRED' },
  save_finance_ai_payroll_groups_control_epoch_not_null: { table: 'save_finance_ai_payroll_groups', definition: 'NOT NULL control_epoch' },
  save_finance_ai_revenue_groups_control_epoch_not_null: { table: 'save_finance_ai_revenue_groups', definition: 'NOT NULL control_epoch' },
};
const foundConstraints = new Map(state.constraints.map(row => [row.name, row]));
const constraints = Object.entries(expectedConstraints).map(([name, expected]) => {
  const row = foundConstraints.get(name);
  return { name, present: !!row, tableMatches: row?.table === expected.table,
    definitionMatches: row?.definition === expected.definition,
    passed: !!row && row.table === expected.table && row.definition === expected.definition };
});
const expectedColumnDefaults = [
  ['saves', 'current_club_id', 'text', false, null], ['saves', 'control_epoch', 'bigint', true, '0'],
  ['save_finance_ai_payroll_groups', 'control_epoch', 'bigint', true, '0'],
  ['save_finance_ai_revenue_groups', 'control_epoch', 'bigint', true, '0'],
  ['save_controlled_club_history', 'account_id', 'uuid', true, null], ['save_controlled_club_history', 'save_id', 'uuid', true, null],
  ['save_controlled_club_history', 'epoch', 'bigint', true, null], ['save_controlled_club_history', 'club_id', 'text', true, null],
  ['save_controlled_club_history', 'command_id', 'uuid', false, null], ['save_controlled_club_history', 'effective_game_date', 'date', true, null],
];
const columnMap = new Map(state.columns.map(row => [`${row.table}.${row.column}`, row]));
const columns = expectedColumnDefaults.map(([table, column, type, notNull, defaultValue]) => {
  const row = columnMap.get(`${table}.${column}`);
  return { table, column, present: !!row, typeMatches: row?.type === type, notNullMatches: row?.not_null === notNull,
    defaultMatches: (row?.default ?? null) === defaultValue,
    passed: !!row && row.type === type && row.not_null === notNull && (row.default ?? null) === defaultValue };
});
const functionSettings = expectedFunctionNames.map(name => {
  const row = functions[name];
  const expectedSecurity = true;
  const settings = (row?.settings ?? []).map(value => value.replaceAll(' ', '')).sort();
  const expectedSettings = name === 'validate_ai_group_batch'
    ? ['plan_cache_mode=force_custom_plan', 'search_path=public,pg_temp'].sort()
    : ['search_path=public,pg_temp'];
  return { name, present: !!row, securityDefiner: row?.securityDefiner === expectedSecurity,
    expectedSettingsMatch: JSON.stringify(settings) === JSON.stringify(expectedSettings),
    signatureMatches: row?.returns === 'trigger' && row?.language === 'plpgsql' && row?.volatility === 'v' && row?.strict === false,
    owner: row?.owner, acl: row?.acl,
    passed: !!row && row.securityDefiner === expectedSecurity && JSON.stringify(settings) === JSON.stringify(expectedSettings)
      && row.returns === 'trigger' && row.language === 'plpgsql' && row.volatility === 'v' && row.strict === false
      && row.acl === '{futebas_migrator=X/futebas_migrator}' };
});
const result = {
  baseline: 'QA5434 read-only PostgreSQL catalog introspection; 2026-12-23',
  databaseIdentity: {
    port: state.port, cluster: state.cluster, database: state.database, owner: state.owner, marker: state.marker,
    emptyAccounts: state.accounts === 0, emptySaves: state.saves === 0, emptyCopies: state.copies === 0, emptyJobs: state.jobs === 0,
  },
  migrationChecksum: { applied: state.applied_checksum, currentFile: evidence.fileChecksum,
    mismatch: state.applied_checksum !== evidence.fileChecksum },
  functionBodies: { allMatch: functionBodyComparison.allBodiesMatch, count: functionBodyComparison.functionComparisons.length },
  triggers: { countExpected: Object.keys(expectedTriggers).length, countFound: Object.keys(triggerMap).length, items: triggerResults,
    exactExpectedNamesPresent: Object.keys(expectedTriggers).every(name => !!triggerMap[name]) },
  expectedConstraints: { items: constraints, allExpectedPresent: constraints.every(row => row.present) },
  columns: { items: columns, allExpectedMatch: columns.every(row => row.passed) },
  functionSettings: { items: functionSettings, allExpectedMatch: functionSettings.every(row => row.passed) },
  tableSettings: state.tableSettings,
  privileges: state.privileges,
  dataMigrationStatements: { savesRowsUpdated: state.saves, saveWorldRowsUpdated: state.save_worlds,
    noPreexistingAccountOrSaveData: state.accounts === 0 && state.saves === 0 && state.save_worlds === 0 },
  caveat: 'Presence/body/signature checks do not recover the exact historical SQL bytes. This report is an equivalence checklist, not authorization to modify schema_migrations.',
};
await writeFile(new URL('./migration-0051-effects-verification.json', import.meta.url), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify({ functionBodies: result.functionBodies, triggers: result.triggers,
  expectedConstraints: result.expectedConstraints.allExpectedPresent, columns: result.columns.allExpectedMatch,
  functionSettings: result.functionSettings.allExpectedMatch, privileges: result.privileges,
  caveat: result.caveat }, null, 2));
