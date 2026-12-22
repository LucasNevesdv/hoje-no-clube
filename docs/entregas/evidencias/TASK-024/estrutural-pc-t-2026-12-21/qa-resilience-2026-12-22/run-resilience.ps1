param(
  [string]$RunName = "recovery-$(Get-Date -Format 'HHmmss')"
)

$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '../../../../../..')).Path
$data = 'C:\Users\user\AppData\Local\FUTEBAS\qa-task024-2026-12-22-5434'
$hba = Join-Path $data 'pg_hba.conf'
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
$pgCtl = Join-Path $pgBin 'pg_ctl.exe'
$pgControl = Join-Path $pgBin 'pg_controldata.exe'
$psql = Join-Path $pgBin 'psql.exe'
$cluster = '7722108184948354668'
$catalog = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'
$baselineHash = '31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647'
$runDir = Join-Path $PSScriptRoot $RunName
New-Item -ItemType Directory -Force -Path $runDir | Out-Null

$originalBytes = [IO.File]::ReadAllBytes($hba)
$originalHash = (Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash
if ($originalHash -ne $baselineHash) { throw '5434 HBA is not the expected SCRAM baseline.' }
$listener = Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 5434 -State Listen -ErrorAction Stop | Select-Object -First 1
$postmaster = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
if ($postmaster.CommandLine -notmatch 'qa-task024-2026-12-22-5434') { throw '5434 postmaster data directory mismatch.' }
$control = & $pgControl $data
$identifierLine = $control | Where-Object { $_ -match '^Database system identifier:' } | Select-Object -First 1
if ($LASTEXITCODE -ne 0 -or -not $identifierLine -or $identifierLine -notmatch ":\s+$cluster") { throw '5434 system identifier mismatch.' }

$dummy = 'qa-process-only-5434'
$runtimeUrl = "postgresql://futebas_app:$dummy@127.0.0.1:5434/gestor_futebol_test"
$migratorUrl = "postgresql://futebas_migrator:$dummy@127.0.0.1:5434/gestor_futebol_test"
$preflightSql = @"
SELECT json_build_object(
 'db',current_database(),'role',current_user,'port',inet_server_port(),
 'owner',(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()),
 'marker',(SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()),
 'cluster',(SELECT system_identifier::text FROM pg_control_system()),
 'accounts',(SELECT count(*) FROM accounts),'saves',(SELECT count(*) FROM saves),
 'copies',(SELECT count(*) FROM save_recovery_copies),'jobs',(SELECT count(*) FROM save_world_advance_jobs),
 'active_catalogs',(SELECT count(*) FROM catalog_import_versions WHERE source_sha256='$catalog' AND is_active),
 'countries',(SELECT count(*) FROM catalog_countries WHERE source_sha256='$catalog'),
 'divisions',(SELECT count(*) FROM catalog_divisions WHERE source_sha256='$catalog'),
 'clubs',(SELECT count(*) FROM catalog_clubs WHERE source_sha256='$catalog'),
 'players',(SELECT count(*) FROM catalog_players WHERE source_sha256='$catalog'),
 'matches',(SELECT count(*) FROM catalog_world_match_templates WHERE source_sha256='$catalog'),
 'migrations',(SELECT count(*) FROM schema_migrations),
 'latest_migration',(SELECT max(version) FROM schema_migrations))::text;
"@
$testProcess = $null
$trustApplied = $false
$exitCode = 99
try {
  $hbaText = [Text.UTF8Encoding]::new($false).GetString($originalBytes)
  $scramLine = 'host all all 127.0.0.1/32 scram-sha-256'
  $scramIndex = $hbaText.IndexOf($scramLine, [StringComparison]::Ordinal)
  if ($scramIndex -lt 0) { throw 'Expected IPv4 SCRAM rule is absent.' }
  $rules = "host gestor_futebol_test futebas_app 127.0.0.1/32 trust`r`nhost gestor_futebol_test futebas_migrator 127.0.0.1/32 trust`r`n"
  [IO.File]::WriteAllBytes($hba, [Text.UTF8Encoding]::new($false).GetBytes($hbaText.Insert($scramIndex, $rules)))
  $trustApplied = $true
  & $pgCtl -D $data reload | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Temporary 5434 HBA reload failed.' }

  $preRaw = & $psql -X -A -t -h 127.0.0.1 -p 5434 -U futebas_migrator -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $preflightSql
  if ($LASTEXITCODE -ne 0) { throw 'QA preflight SQL failed.' }
  $pre = $preRaw | ConvertFrom-Json
  if ($pre.db -ne 'gestor_futebol_test' -or $pre.role -ne 'futebas_migrator' -or [int]$pre.port -ne 5434 -or
      $pre.owner -ne 'futebas_migrator' -or $pre.marker -ne 'futebas:task-004:test' -or $pre.cluster -ne $cluster) {
    throw 'QA database identity mismatch.'
  }
  if ([int]$pre.accounts -ne 0 -or [int]$pre.saves -ne 0 -or [int]$pre.copies -ne 0 -or [int]$pre.jobs -ne 0) {
    throw 'QA cluster is not empty of accounts/saves/jobs; refusing to run.'
  }
  if ([int]$pre.active_catalogs -ne 1 -or [int]$pre.countries -ne 96 -or [int]$pre.divisions -ne 200 -or
      [int]$pre.clubs -ne 3326 -or [int]$pre.players -ne 78405 -or [int]$pre.matches -ne 8232 -or
      [int]$pre.migrations -ne 50 -or $pre.latest_migration -ne '0050_ai_payroll_aggregate_details') {
    throw 'Official catalog/migration count mismatch.'
  }
  $pre | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $runDir 'preflight.json') -Encoding utf8

  $env:TEST_DATABASE_URL = $runtimeUrl
  $env:TEST_MIGRATOR_DATABASE_URL = $migratorUrl
  $env:FUTEBAS_RUNTIME_PASSWORD = $dummy
  $env:FUTEBAS_MIGRATOR_PASSWORD = $dummy
  $env:DATABASE_URL = $runtimeUrl
  $env:MIGRATOR_DATABASE_URL = $migratorUrl
  $env:DATABASE_ADMIN_URL = $migratorUrl
  $env:WORLD_TIME_EXPECTED_PORT = '5434'
  $env:WORLD_TIME_EXPECTED_CLUSTER = $cluster
  $env:E2E_USE_OFFICIAL_CATALOG = '1'
  $env:WORLD_TIME_CALENDAR_TYPE = 'crossed'
  $env:E2E_DIAGNOSTICS = '0'
  $env:TASK024_RESILIENCE_QA = '1'
  $node = (Get-Command node.exe).Source
  $arguments = @('--env-file-if-exists=.env','node_modules/@playwright/test/cli.js','test',
    'frontend/tests/e2e/task024-resilience-qa.spec.ts','--workers=1','--output',(Join-Path $runDir 'playwright-results'))
  $testProcess = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $project `
    -RedirectStandardOutput (Join-Path $runDir 'stdout.log') -RedirectStandardError (Join-Path $runDir 'stderr.log') `
    -Wait -PassThru -WindowStyle Hidden
  $exitCode = $testProcess.ExitCode

  $postRaw = & $psql -X -A -t -h 127.0.0.1 -p 5434 -U futebas_migrator -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $preflightSql
  if ($LASTEXITCODE -ne 0) { throw 'QA postflight SQL failed.' }
  $post = $postRaw | ConvertFrom-Json
  $post | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $runDir 'postflight.json') -Encoding utf8
} finally {
  if ($testProcess -and -not $testProcess.HasExited) { Stop-Process -Id $testProcess.Id -Force }
  if ($trustApplied) {
    [IO.File]::WriteAllBytes($hba, $originalBytes)
    & $pgCtl -D $data reload | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Restoring 5434 HBA failed.' }
  }
  foreach ($name in @('TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL','FUTEBAS_RUNTIME_PASSWORD','FUTEBAS_MIGRATOR_PASSWORD',
      'DATABASE_URL','MIGRATOR_DATABASE_URL','DATABASE_ADMIN_URL','WORLD_TIME_EXPECTED_PORT','WORLD_TIME_EXPECTED_CLUSTER',
      'E2E_USE_OFFICIAL_CATALOG','WORLD_TIME_CALENDAR_TYPE','E2E_DIAGNOSTICS','TASK024_RESILIENCE_QA')) {
    Remove-Item "Env:$name" -ErrorAction SilentlyContinue
  }
}

$restoredHash = (Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash
$scramRule = (Select-String -LiteralPath $hba -Pattern '^host\s+all\s+all\s+127\.0\.0\.1/32\s+scram-sha-256\s*$').Count -gt 0
$trustAbsent = (Select-String -LiteralPath $hba -Pattern '^host\s+gestor_futebol_test\s+(futebas_app|futebas_migrator)\s+127\.0\.0\.1/32\s+trust\s*$').Count -eq 0
$result = [ordered]@{
  testCommand = 'node --env-file-if-exists=.env node_modules/@playwright/test/cli.js test frontend/tests/e2e/task024-resilience-qa.spec.ts --workers=1'
  exitCode = $exitCode
  database = 'gestor_futebol_test'
  port = 5434
  systemIdentifier = $cluster
  hbaHashRestored = $restoredHash
  hbaScramRuleRestored = $scramRule
  temporaryTrustAbsent = $trustAbsent
  preflight = $pre
  postflight = $post
}
$result | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $runDir 'summary.json') -Encoding utf8
$result | ConvertTo-Json -Depth 8
if ($restoredHash -ne $baselineHash -or -not $scramRule -or -not $trustAbsent -or $exitCode -ne 0 -or
    [int]$post.accounts -ne 0 -or [int]$post.saves -ne 0 -or [int]$post.copies -ne 0 -or [int]$post.jobs -ne 0) {
  exit 1
}
