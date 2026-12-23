param([switch]$ApplyMigration, [switch]$RunFocusedTest, [switch]$ApplyMigration52,
  [switch]$RunFocusedTest52, [switch]$ApplyMigration53, [switch]$RunFocusedTest53,
  [int]$ExpectedMigrations = 50, [string]$TestNamePattern = '',
  [string]$TestFile = 'backend/tests/integration/controlled-club.integration.test.ts',
  [int]$TestTimeoutMs = 120000,
  [string]$ExpectedLatest = '0050_ai_payroll_aggregate_details')
$ErrorActionPreference = 'Stop'
$data = 'C:\Users\user\AppData\Local\FUTEBAS\qa-task024-2026-12-22-5434'
$hba = Join-Path $data 'pg_hba.conf'
$control = 'C:\Program Files\PostgreSQL\18\bin\pg_controldata.exe'
$ctl = 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$expectedId = '7722108184948354668'
$expectedHba = '31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647'
$directory = (Resolve-Path -LiteralPath $data).Path
if ($directory -ne $data) { throw 'QA data path changed' }
$idLine = & $control -D $data | Select-String -Pattern 'Database system identifier:'
if ($LASTEXITCODE -ne 0 -or -not $idLine -or (($idLine.ToString() -split ':')[-1].Trim() -ne $expectedId)) { throw 'QA cluster identifier mismatch' }
$pidLines = Get-Content -LiteralPath (Join-Path $data 'postmaster.pid') -TotalCount 4
if ($pidLines.Count -lt 4 -or $pidLines[1].Replace('/', '\') -ne $data -or $pidLines[3] -ne '5434') { throw 'QA postmaster path or port mismatch' }
if ((Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash -ne $expectedHba) { throw 'QA HBA baseline mismatch' }
$original = [IO.File]::ReadAllText($hba)
$trust = "host gestor_futebol_test all 127.0.0.1/32 trust" + [Environment]::NewLine
try {
  [IO.File]::WriteAllText($hba, $trust + $original)
  & $ctl reload -D $data | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'QA reload failed' }
  $sql = @'
SELECT json_build_object(
  'identity', json_build_object('db',current_database(),'role',current_user,'port',inet_server_port(),
    'cluster',(SELECT system_identifier::text FROM pg_control_system()),
    'owner',(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()),
    'marker',(SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()),
    'data_directory',current_setting('data_directory')),
  'counts', json_build_object('accounts',(SELECT count(*) FROM accounts),'saves',(SELECT count(*) FROM saves),
    'copies',(SELECT count(*) FROM save_recovery_copies),'jobs',(SELECT count(*) FROM save_world_advance_jobs),
    'clients',(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend'),
    'migrations',(SELECT count(*) FROM schema_migrations),'latest',(SELECT max(version) FROM schema_migrations),
    'countries',(SELECT count(*) FROM catalog_countries WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'divisions',(SELECT count(*) FROM catalog_divisions WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'clubs',(SELECT count(*) FROM catalog_clubs WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'players',(SELECT count(*) FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'matches',(SELECT count(*) FROM catalog_world_match_templates WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'active_catalog',(SELECT count(*) FROM catalog_import_versions WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987' AND is_active)
  ))::text;
'@
  $raw = & $psql -X -w -A -t -h 127.0.0.1 -p 5434 -U postgres -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $sql
  if ($LASTEXITCODE -ne 0) { throw 'QA SQL preflight failed' }
  $state = $raw | ConvertFrom-Json
  $identity = $state.identity
  $counts = $state.counts
  $safe = $identity.db -eq 'gestor_futebol_test' -and $identity.role -eq 'postgres' -and $identity.port -eq 5434 -and
    $identity.cluster -eq $expectedId -and $identity.owner -eq 'futebas_migrator' -and $identity.marker -eq 'futebas:task-004:test' -and
    $identity.data_directory.Replace('/', '\') -eq $data -and
    $counts.accounts -eq 0 -and $counts.saves -eq 0 -and $counts.copies -eq 0 -and $counts.jobs -eq 0 -and $counts.clients -eq 0 -and
    $counts.migrations -eq $ExpectedMigrations -and $counts.latest -eq $ExpectedLatest -and
    $counts.countries -eq 96 -and $counts.divisions -eq 200 -and $counts.clubs -eq 3326 -and $counts.players -eq 78405 -and
    $counts.matches -eq 8232 -and $counts.active_catalog -eq 1
  if (-not $safe) { throw 'QA identity, emptiness, migrations or catalog mismatch' }
  if ($ApplyMigration -or $ApplyMigration52 -or $ApplyMigration53) {
    if ($ApplyMigration53) {
      if ($ExpectedMigrations -ne 52 -or $ExpectedLatest -ne '0052_recovery_chunked_snapshot') { throw 'Unexpected migration 0053 baseline' }
      $afterCount = 53
      $afterLatest = '0053_recovery_chunk_limit'
    } elseif ($ApplyMigration52) {
      if ($ExpectedMigrations -ne 51 -or $ExpectedLatest -ne '0051_controlled_club_history') { throw 'Unexpected migration 0052 baseline' }
      $afterCount = 52
      $afterLatest = '0052_recovery_chunked_snapshot'
    } else {
      if ($ExpectedMigrations -ne 50 -or $ExpectedLatest -ne '0050_ai_payroll_aggregate_details') { throw 'Unexpected migration baseline' }
      $afterCount = 51
      $afterLatest = '0051_controlled_club_history'
    }
    $dummy = 'qa-controlled-club-local-window'
    $env:TEST_DATABASE_URL = "postgresql://futebas_app:$dummy@127.0.0.1:5434/gestor_futebol_test"
    $env:TEST_MIGRATOR_DATABASE_URL = "postgresql://futebas_migrator:$dummy@127.0.0.1:5434/gestor_futebol_test"
    $env:DATABASE_ADMIN_URL = "postgresql://postgres:$dummy@127.0.0.1:5434/gestor_futebol_test"
    $env:FUTEBAS_RUNTIME_PASSWORD = $dummy
    $env:FUTEBAS_MIGRATOR_PASSWORD = $dummy
    $nodeDir = 'C:\Users\user\AppData\Local\FUTEBAS\tools\node-v26.14.0-win-x64'
    $env:PATH = $nodeDir + ';' + $env:PATH
    & (Join-Path $nodeDir 'node.exe') --env-file-if-exists=.env --import tsx backend/scripts/database-cli.ts test | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'QA migration runner failed' }
    $afterRaw = & $psql -X -w -A -t -h 127.0.0.1 -p 5434 -U postgres -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $sql
    if ($LASTEXITCODE -ne 0) { throw 'QA post-migration SQL failed' }
    $after = $afterRaw | ConvertFrom-Json
    if ($after.counts.migrations -ne $afterCount -or $after.counts.latest -ne $afterLatest -or
      $after.counts.accounts -ne 0 -or $after.counts.saves -ne 0 -or $after.counts.copies -ne 0 -or
      $after.counts.jobs -ne 0 -or $after.counts.clients -ne 0 -or
      $after.counts.players -ne 78405 -or $after.counts.clubs -ne 3326 -or $after.counts.active_catalog -ne 1) {
      throw 'QA post-migration identity/data mismatch'
    }
    @{ before = $state; after = $after; migration = $afterLatest } | ConvertTo-Json -Depth 6
  } elseif ($RunFocusedTest -or $RunFocusedTest52 -or $RunFocusedTest53) {
    if ($TestFile -notmatch '^backend/tests/integration/[A-Za-z0-9._-]+\.test\.ts$' -or $TestTimeoutMs -lt 1000 -or $TestTimeoutMs -gt 600000) { throw 'Focused QA test file or timeout is invalid.' }
    if ($RunFocusedTest53) {
      if ($ExpectedMigrations -ne 53 -or $ExpectedLatest -ne '0053_recovery_chunk_limit') { throw 'Unexpected focused-test migration 0053 baseline' }
    } elseif ($RunFocusedTest52) {
      if ($ExpectedMigrations -ne 52 -or $ExpectedLatest -ne '0052_recovery_chunked_snapshot') { throw 'Unexpected focused-test migration 0052 baseline' }
    } elseif ($ExpectedMigrations -ne 51 -or $ExpectedLatest -ne '0051_controlled_club_history') { throw 'Unexpected focused-test migration baseline' }
    $dummy = 'qa-controlled-club-local-window'
    $env:TEST_DATABASE_URL = "postgresql://futebas_app:$dummy@127.0.0.1:5434/gestor_futebol_test"
    $env:TEST_MIGRATOR_DATABASE_URL = "postgresql://futebas_migrator:$dummy@127.0.0.1:5434/gestor_futebol_test"
    $env:DATABASE_ADMIN_URL = "postgresql://postgres:$dummy@127.0.0.1:5434/gestor_futebol_test"
    $env:FUTEBAS_RUNTIME_PASSWORD = $dummy
    $env:FUTEBAS_MIGRATOR_PASSWORD = $dummy
    $nodeDir = 'C:\Users\user\AppData\Local\FUTEBAS\tools\node-v26.14.0-win-x64'
    $env:PATH = $nodeDir + ';' + $env:PATH
    if ($RunFocusedTest53 -and $TestNamePattern) {
      & (Join-Path $nodeDir 'node.exe') --max-old-space-size=4096 node_modules/vitest/vitest.mjs run $TestFile -t $TestNamePattern --testTimeout $TestTimeoutMs
    } elseif ($RunFocusedTest53) {
      & (Join-Path $nodeDir 'node.exe') --max-old-space-size=4096 node_modules/vitest/vitest.mjs run $TestFile --testTimeout $TestTimeoutMs
    } else {
      & (Join-Path $nodeDir 'node.exe') node_modules/vitest/vitest.mjs run $TestFile --testTimeout $TestTimeoutMs
    }
    $testExit = $LASTEXITCODE
    $afterRaw = & $psql -X -w -A -t -h 127.0.0.1 -p 5434 -U postgres -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $sql
    if ($LASTEXITCODE -ne 0) { throw 'QA focused-test postflight failed' }
    $after = $afterRaw | ConvertFrom-Json
    if ($after.counts.accounts -ne 0 -or $after.counts.saves -ne 0 -or $after.counts.copies -ne 0 -or
      $after.counts.jobs -ne 0 -or $after.counts.clients -ne 0 -or $after.counts.migrations -ne $ExpectedMigrations -or
      $after.counts.players -ne 78405 -or $after.counts.clubs -ne 3326 -or $after.counts.active_catalog -ne 1) {
      throw 'QA focused-test postflight data mismatch'
    }
    if ($testExit -ne 0) { throw "QA focused test failed with exit $testExit" }
    @{ before = $state; after = $after; testExit = $testExit } | ConvertTo-Json -Depth 6
  } else {
    $state | ConvertTo-Json -Depth 5
  }
} finally {
  [IO.File]::WriteAllText($hba, $original)
  & $ctl reload -D $data | Out-Null
  if ((Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash -ne $expectedHba) { throw 'QA HBA restore mismatch' }
}
