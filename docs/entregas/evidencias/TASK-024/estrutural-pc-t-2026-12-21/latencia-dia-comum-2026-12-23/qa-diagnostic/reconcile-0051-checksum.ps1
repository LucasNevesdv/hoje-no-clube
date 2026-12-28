$ErrorActionPreference = 'Stop'
$dataDirectory = 'C:\Users\user\AppData\Local\FUTEBAS\qa-task024-2026-12-22-5434'
$hbaPath = Join-Path $dataDirectory 'pg_hba.conf'
$pgCtl = 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$baselineHbaHash = '31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647'
$oldChecksum = 'a29ca8a9fe981d200a8333fcd5714589c0cc599226f24476d3b225a082855442'
$newChecksum = '8aaabb61fdbbc9afa9060e3497dc6583ac80f260e85846064239c34227e888c1'
$beforeHbaHash = (Get-FileHash -LiteralPath $hbaPath -Algorithm SHA256).Hash
if ($beforeHbaHash -ne $baselineHbaHash) { throw '5434 HBA baseline mismatch; refusing metadata reconciliation' }
$originalHba = [IO.File]::ReadAllText($hbaPath)
$sql = @'
BEGIN;
DO $$
DECLARE changed integer;
BEGIN
  IF current_database() <> 'gestor_futebol_test' OR inet_server_port() <> 5434 OR
     (SELECT system_identifier::text FROM pg_control_system()) <> '7722108184948354668' OR
     (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()) <> 'futebas_migrator' OR
     (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) <> 'futebas:task-004:test' THEN
    RAISE EXCEPTION 'QA identity guard failed';
  END IF;
  IF (SELECT count(*) FROM accounts) <> 0 OR (SELECT count(*) FROM saves) <> 0 OR
     (SELECT count(*) FROM save_worlds) <> 0 OR (SELECT count(*) FROM save_recovery_copies) <> 0 OR
     (SELECT count(*) FROM save_world_advance_jobs) <> 0 OR
     (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend') <> 0 THEN
    RAISE EXCEPTION 'QA data/client guard failed';
  END IF;
  IF (SELECT count(*) FROM schema_migrations) <> 53 OR
     (SELECT max(version) FROM schema_migrations) <> '0053_recovery_chunk_limit' OR
     (SELECT count(*) FROM schema_migrations WHERE version='0051_controlled_club_history' AND checksum='a29ca8a9fe981d200a8333fcd5714589c0cc599226f24476d3b225a082855442') <> 1 THEN
    RAISE EXCEPTION 'Migration checksum/version guard failed';
  END IF;
  IF (SELECT count(*) FROM catalog_import_versions WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987' AND is_active) <> 1 OR
     (SELECT count(*) FROM catalog_clubs WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') <> 3326 OR
     (SELECT count(*) FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') <> 78405 OR
     (SELECT count(*) FROM catalog_world_match_templates WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987') <> 8232 THEN
    RAISE EXCEPTION 'Official catalog guard failed';
  END IF;
  UPDATE schema_migrations SET checksum='8aaabb61fdbbc9afa9060e3497dc6583ac80f260e85846064239c34227e888c1'
    WHERE version='0051_controlled_club_history'
      AND checksum='a29ca8a9fe981d200a8333fcd5714589c0cc599226f24476d3b225a082855442';
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'Expected exactly one checksum metadata row update, got %',changed; END IF;
END $$;
COMMIT;
SELECT json_build_object('database',current_database(),'port',inet_server_port(),
  'cluster',(SELECT system_identifier::text FROM pg_control_system()),
  'version','0051_controlled_club_history','checksum',checksum,
  'accounts',(SELECT count(*) FROM accounts),'saves',(SELECT count(*) FROM saves),
  'copies',(SELECT count(*) FROM save_recovery_copies),'jobs',(SELECT count(*) FROM save_world_advance_jobs),
  'migrations',(SELECT count(*) FROM schema_migrations),'latest',(SELECT max(version) FROM schema_migrations))::text
  FROM schema_migrations WHERE version='0051_controlled_club_history';
'@
$trustRule = "host gestor_futebol_test all 127.0.0.1/32 trust" + [Environment]::NewLine
$writeStartedAt = [DateTime]::UtcNow.ToString('o')
$commandSucceeded = $false
try {
  [IO.File]::WriteAllText($hbaPath, $trustRule + $originalHba)
  & $pgCtl reload -D $dataDirectory | Out-Null
  if ($LASTEXITCODE -ne 0) { throw '5434 guarded reload failed' }
  $result = & $psql -X -A -t -h 127.0.0.1 -p 5434 -U postgres -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $sql
  if ($LASTEXITCODE -ne 0) { throw 'guarded checksum reconciliation transaction failed' }
  $result | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'migration-0051-reconciliation-result.txt') -Encoding utf8
  $commandSucceeded = $true
} finally {
  [IO.File]::WriteAllText($hbaPath, $originalHba)
  & $pgCtl reload -D $dataDirectory | Out-Null
}
$afterHbaHash = (Get-FileHash -LiteralPath $hbaPath -Algorithm SHA256).Hash
if ($afterHbaHash -ne $baselineHbaHash) { throw '5434 HBA was not restored to baseline' }
if (-not $commandSucceeded) { throw 'Reconciliation did not complete' }
[pscustomobject]@{
  writeStartedAtUtc = $writeStartedAt
  operation = 'single guarded UPDATE to schema_migrations.checksum; no DDL or save/catalog rows touched'
  oldChecksum = $oldChecksum
  newChecksum = $newChecksum
  returnedRow = ($result -join '').Trim()
  hbaRestored = $afterHbaHash -eq $baselineHbaHash
  hbaHash = $afterHbaHash
} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'migration-0051-reconciliation-summary.json') -Encoding utf8
"RECONCILIATION_COMPLETE=$commandSucceeded HBA_RESTORED=$($afterHbaHash -eq $baselineHbaHash)"
