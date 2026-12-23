param([string[]]$RunName = @('crossed-1', 'crossed-2', 'crossed-3'))
$ErrorActionPreference = 'Stop'
$project = 'C:\Pj\FUTEBAS'
$pgCtl = 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe'
$data = 'C:\Users\user\AppData\Local\FUTEBAS\qa-task024-2026-12-22-5434'
$hba = Join-Path $data 'pg_hba.conf'
$originalHba = [IO.File]::ReadAllText($hba)
$baselineHbaHash = (Get-FileHash -Algorithm SHA256 $hba).Hash
$evidence = Join-Path $project 'docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/e2-normal-flow/e2e-final-crossed-revision-fix-traces-2026-12-23'
$worldRoot = Join-Path $project 'docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/e2-normal-flow'
New-Item -ItemType Directory -Force -Path $evidence | Out-Null
$dummy = 'qa-temporary-five-series-window'
$env:TEST_DATABASE_URL = "postgresql://futebas_app:$dummy@127.0.0.1:5434/gestor_futebol_test"
$env:TEST_MIGRATOR_DATABASE_URL = "postgresql://futebas_migrator:$dummy@127.0.0.1:5434/gestor_futebol_test"
$env:DATABASE_URL = $env:TEST_DATABASE_URL
$env:MIGRATOR_DATABASE_URL = $env:TEST_MIGRATOR_DATABASE_URL
$env:DATABASE_ADMIN_URL = "postgresql://postgres:$dummy@127.0.0.1:5434/gestor_futebol_test"
$env:FUTEBAS_RUNTIME_PASSWORD = $dummy
$env:FUTEBAS_MIGRATOR_PASSWORD = $dummy
$env:WORLD_TIME_EXPECTED_PORT = '5434'
$env:WORLD_TIME_EXPECTED_CLUSTER = '7722108184948354668'
$env:E2E_USE_OFFICIAL_CATALOG = '1'
$env:WORLD_TIME_EXPECTED_PORT = '5434'
$env:WORLD_TIME_EXPECTED_CLUSTER = '7722108184948354668'
$env:E2E_USE_OFFICIAL_CATALOG = '1'

$verifyCode = @'
import pg from 'pg';
import fs from 'node:fs/promises';
const admin = new pg.Pool({ connectionString: process.env.DATABASE_ADMIN_URL, max: 1 });
const pool = new pg.Pool({ connectionString: process.env.TEST_MIGRATOR_DATABASE_URL, max: 1 });
try {
  const { rows: [server] } = await admin.query(`SELECT current_setting('data_directory') data_directory,
    (SELECT system_identifier::text FROM pg_control_system()) cluster, inet_server_addr() address, inet_server_port() port`);
  const { rows: [identity] } = await pool.query(`SELECT current_database() db, current_user role, inet_server_port() port,
    (SELECT system_identifier::text FROM pg_control_system()) cluster, pg_get_userbyid(datdba) owner,
    shobj_description(oid,'pg_database') marker FROM pg_database WHERE datname=current_database()`);
  const { rows: [counts] } = await pool.query(`SELECT
    (SELECT count(*)::int FROM accounts) accounts, (SELECT count(*)::int FROM saves) saves,
    (SELECT count(*)::int FROM save_recovery_copies) copies, (SELECT count(*)::int FROM schema_migrations) migrations,
    (SELECT max(version)::text FROM schema_migrations) latest_migration,
    (SELECT count(*)::int FROM catalog_players WHERE source_sha256=$1) players,
    (SELECT count(*)::int FROM catalog_clubs WHERE source_sha256=$1) clubs,
    (SELECT count(*)::int FROM catalog_world_match_templates WHERE source_sha256=$1) matches,
    (SELECT count(*)::int FROM catalog_countries WHERE source_sha256=$1) countries,
    (SELECT count(*)::int FROM catalog_divisions WHERE source_sha256=$1) divisions,
    (SELECT count(*)::int FROM catalog_import_versions WHERE source_sha256=$1 AND is_active) active`,
    ['d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987']);
  const { rows: [activity] } = await pool.query(`SELECT count(*)::int clients FROM pg_stat_activity
    WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend'`);
  const out = { at: new Date().toISOString(), identity, server, counts, activity };
  if (identity.db !== 'gestor_futebol_test' || identity.port !== 5434 || identity.cluster !== '7722108184948354668' ||
      identity.owner !== 'futebas_migrator' || identity.marker !== 'futebas:task-004:test' ||
      server.data_directory !== 'C:/Users/user/AppData/Local/FUTEBAS/qa-task024-2026-12-22-5434' ||
      counts.accounts || counts.saves || counts.copies || counts.migrations !== 53 ||
      counts.latest_migration !== '0053_recovery_chunk_limit' || counts.players !== 78405 || counts.clubs !== 3326 ||
      counts.matches !== 8232 || counts.countries !== 96 || counts.divisions !== 200 || counts.active !== 1 || activity.clients) {
    throw new Error('QA identity/catalog/fixture gate mismatch');
  }
  await fs.writeFile(process.env.VERIFY_PATH, JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out));
} finally { await admin.end(); await pool.end(); }
'@

$availableRuns = @(
  @{ name = 'crossed-1'; calendar = 'crossed' },
  @{ name = 'crossed-2'; calendar = 'crossed' },
  @{ name = 'crossed-3'; calendar = 'crossed' }
)
$requestedRuns = @($RunName)
$distinctRequestedRuns = @($requestedRuns | Select-Object -Unique)
if ($requestedRuns.Count -ne $distinctRequestedRuns.Count) { throw 'Requested crossed run name is duplicated.' }
$runs = @($availableRuns | Where-Object { $_.name -in $requestedRuns })
if ($runs.Count -ne $requestedRuns.Count) { throw 'Requested crossed run name is unknown.' }
$results = [System.Collections.Generic.List[object]]::new()
$node = (Get-Command npm.cmd).Source
$pgTrustLine = "host gestor_futebol_test all 127.0.0.1/32 trust`r`n"

try {
  foreach ($run in $runs) {
    $runDir = Join-Path $evidence $run.name
    New-Item -ItemType Directory -Force -Path $runDir | Out-Null
    $env:WORLD_TIME_CALENDAR_TYPE = $run.calendar
    $env:PGAPPNAME = "task024-e2e-$($run.name)"
    $env:E2E_C5_STAGE_LOG_PATH = (Join-Path $runDir 'worker-stages.jsonl')
    $env:VERIFY_PATH = Join-Path $runDir 'preflight.json'
    [IO.File]::WriteAllText($hba, $pgTrustLine + $originalHba)
    & $pgCtl reload -D $data | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "$($run.name): trust reload failed" }
    $verifyCode | node --input-type=module
    if ($LASTEXITCODE -ne 0) { throw "$($run.name): preflight failed; no test launched" }

    $runEvidenceBefore = @(Get-ChildItem -LiteralPath $worldRoot -Directory -Recurse |
      Where-Object { Test-Path (Join-Path $_.FullName 'per-day-click-to-ui.json') } |
      ForEach-Object { $_.FullName })
    $env:WORLD_TIME_CALENDAR_TYPE = $run.calendar
    $out = Join-Path $runDir 'stdout.log'
    $err = Join-Path $runDir 'stderr.log'
    $playwrightOutput = Join-Path $runDir 'playwright-results'
    New-Item -ItemType Directory -Force -Path $playwrightOutput | Out-Null
    $args = @('run','test:e2e','--','frontend/tests/e2e/task024-c5.spec.ts','--workers=1','--output',$playwrightOutput)
    $watch = [Diagnostics.Stopwatch]::StartNew()
    $process = Start-Process -FilePath $node -ArgumentList $args -WorkingDirectory $project `
      -RedirectStandardOutput $out -RedirectStandardError $err -Wait -PassThru -WindowStyle Hidden
    $watch.Stop()
    $runResult = [ordered]@{ name = $run.name; calendar = $run.calendar; exitCode = $process.ExitCode;
      elapsedMs = $watch.ElapsedMilliseconds; at = (Get-Date).ToUniversalTime().ToString('o') }

    & $pgCtl reload -D $data | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "$($run.name): postflight trust reload failed" }
    $env:VERIFY_PATH = Join-Path $runDir 'postflight.json'
    $verifyCode | node --input-type=module
    if ($LASTEXITCODE -ne 0) { throw "$($run.name): postflight failed; stopping" }
    [IO.File]::WriteAllText($hba, $originalHba)
    & $pgCtl reload -D $data | Out-Null
    $scramOk = $LASTEXITCODE -eq 0 -and (Get-FileHash -Algorithm SHA256 $hba).Hash -eq $baselineHbaHash
    $runResult.scramHashRestored = $scramOk

    $timingCandidates = @(Get-ChildItem -LiteralPath $worldRoot -Directory -Recurse |
      Where-Object { $_.FullName -notin $runEvidenceBefore -and (Test-Path (Join-Path $_.FullName 'per-day-click-to-ui.json')) } |
      Sort-Object LastWriteTime -Descending)
    if ($timingCandidates.Count -gt 0) {
      $timingPath = Join-Path $timingCandidates[0].FullName 'per-day-click-to-ui.json'
      $timing = Get-Content -Raw $timingPath | ConvertFrom-Json
      $runResult.timingPath = $timingPath
      $runResult.timingRows = $timing.timings.Count
      $max = $timing.timings | Sort-Object clickToUsableUiMs -Descending | Select-Object -First 1
      $runResult.maxDay = "$($max.from) to $($max.to)"
      $runResult.maxMs = $max.clickToUsableUiMs
      $runResult.over10s = @($timing.timings | Where-Object { $_.clickToUsableUiMs -gt 10000 }).Count
      $runResult.monthEnds = @($timing.timings | Where-Object { $_.phase -like 'month_end*' })
      $runResult.rollovers = @($timing.timings | Where-Object { $_.phase -like 'rollover*' })
      $runResult.mobile = @($timing.timings | Where-Object { $_.phase -eq 'mobile_touch' })
    }
    $runResult | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $runDir 'e2e-result.json') -Encoding utf8
    $results.Add([pscustomobject]$runResult)
    $results | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $evidence 'series-progress.json') -Encoding utf8
    if (-not $scramOk -or $process.ExitCode -ne 0 -or $runResult.over10s -gt 0 -or $timingCandidates.Count -eq 0) {
      Write-Output "STOP after $($run.name): exit=$($process.ExitCode), over10=$($runResult.over10s), scram=$scramOk"
      break
    }
    Write-Output "PASS $($run.name) $($run.calendar): rows=$($runResult.timingRows), max=$($runResult.maxMs) ms"
  }
} finally {
  [IO.File]::WriteAllText($hba, $originalHba)
  & $pgCtl reload -D $data | Out-Null
  Remove-Item Env:TEST_DATABASE_URL,Env:TEST_MIGRATOR_DATABASE_URL,Env:DATABASE_URL,Env:MIGRATOR_DATABASE_URL,
    Env:DATABASE_ADMIN_URL,Env:FUTEBAS_RUNTIME_PASSWORD,Env:FUTEBAS_MIGRATOR_PASSWORD,Env:WORLD_TIME_EXPECTED_PORT,
    Env:WORLD_TIME_EXPECTED_CLUSTER,Env:WORLD_TIME_CALENDAR_TYPE,Env:E2E_USE_OFFICIAL_CATALOG,
    Env:E2E_C5_STAGE_LOG_PATH,Env:PGAPPNAME,Env:VERIFY_PATH -ErrorAction SilentlyContinue
}
$results | ConvertTo-Json -Depth 8
