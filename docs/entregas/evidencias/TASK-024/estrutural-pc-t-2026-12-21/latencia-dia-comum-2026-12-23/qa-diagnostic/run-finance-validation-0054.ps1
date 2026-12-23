$ErrorActionPreference = 'Stop'
$project = 'C:\Pj\FUTEBAS'
$data = 'C:\Users\user\AppData\Local\FUTEBAS\qa-task024-2026-12-22-5434'
$hba = Join-Path $data 'pg_hba.conf'
$pgCtl = 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$test = Join-Path $project 'backend/tests/integration/finance-ledger.integration.test.ts'
$baselineHash = '31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647'
$cluster = '7722108184948354668'
$catalog = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'
$runDir = Join-Path $PSScriptRoot ('finance-validation-0054-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -ItemType Directory -Path $runDir -ErrorAction Stop | Out-Null

$originalHba = $null
$hbaTouched = $false
$operationError = $null
$restoreErrors = [Collections.Generic.List[string]]::new()
$pre = $null
$post = $null
$preflightVerified = $false
$postflightVerified = $false
$abortPostflightRecorded = $false
$testExitCode = $null
$watchdogTimedOut = $false
$restoredHash = $null
$temporaryHash = $null
$beforeRestoreHash = $null
$dummy = 'qa-local-trust-only'
$envNames = @('PGPASSWORD','TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL','DATABASE_URL',
  'MIGRATOR_DATABASE_URL','DATABASE_ADMIN_URL','FUTEBAS_RUNTIME_PASSWORD','FUTEBAS_MIGRATOR_PASSWORD',
  'FUTEBAS_QA_PROFILE_APPNAME','FUTEBAS_QA_AUTO_EXPLAIN','WORLD_TIME_TRACE_COMMIT_DATE',
  'WORLD_TIME_EXCLUSIVE_QA_WINDOW','WORLD_TIME_FUNCTION_STATS','WORLD_TIME_CLEAN_PROFILE',
  'WORLD_TIME_PROFILE_MAX_STEPS','WORLD_TIME_EXPECTED_PORT','WORLD_TIME_EXPECTED_CLUSTER',
  'FUTEBAS_QA_CLEANUP_FINANCE_0054','FUTEBAS_QA_BASELINE_CATALOG_SHAS')
$envBefore = @{}
foreach ($name in $envNames) { $envBefore[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }

function Invoke-QaSql([string]$Sql) {
  $result = & $psql -X -w -A -t -h 127.0.0.1 -p 5434 -U postgres -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $Sql
  if ($LASTEXITCODE -ne 0) { throw "QA5434 read-only SQL failed (exit $LASTEXITCODE)" }
  return ($result | Out-String).Trim()
}

function Read-Inventory {
  $sql = @'
SELECT json_build_object(
  'identity',json_build_object('database',current_database(),'role',current_user,'port',inet_server_port(),
    'address',inet_server_addr(),'cluster',(SELECT system_identifier::text FROM pg_control_system()),
    'data_directory',current_setting('data_directory'),
    'owner',(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()),
    'marker',(SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()),
    'postmaster_start',pg_postmaster_start_time()::text),
  'counts',json_build_object('accounts',(SELECT count(*) FROM accounts),'saves',(SELECT count(*) FROM saves),
    'worlds',(SELECT count(*) FROM save_worlds),'copies',(SELECT count(*) FROM save_recovery_copies),
    'jobs',(SELECT count(*) FROM save_world_advance_jobs),
    'queue',(SELECT count(*) FROM finance_validation_queue),
    'arm',(SELECT count(*) FROM finance_validation_arm)),
  'catalog',json_build_object(
    'players',(SELECT count(*) FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'clubs',(SELECT count(*) FROM catalog_clubs WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'matches',(SELECT count(*) FROM catalog_world_match_templates WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'countries',(SELECT count(*) FROM catalog_countries WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'divisions',(SELECT count(*) FROM catalog_divisions WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
    'active',(SELECT count(*) FROM catalog_import_versions WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987' AND is_active)),
  'catalog_versions',(SELECT coalesce(json_agg(json_build_object('sha',v.source_sha256,
    'source_file',v.source_file,'status',v.status,'active',v.is_active,
    'countries',(SELECT count(*) FROM catalog_countries c WHERE c.source_sha256=v.source_sha256),
    'divisions',(SELECT count(*) FROM catalog_divisions d WHERE d.source_sha256=v.source_sha256),
    'clubs',(SELECT count(*) FROM catalog_clubs c WHERE c.source_sha256=v.source_sha256),
    'players',(SELECT count(*) FROM catalog_players p WHERE p.source_sha256=v.source_sha256),
    'base_versions',(SELECT count(*) FROM catalog_world_base_versions b WHERE b.source_sha256=v.source_sha256),
    'matches',(SELECT count(*) FROM catalog_world_match_templates m WHERE m.source_sha256=v.source_sha256)
    ) ORDER BY v.source_sha256),'[]'::json) FROM catalog_import_versions v),
  'migrations',(SELECT coalesce(json_agg(json_build_object('version',version,'checksum',checksum) ORDER BY version),'[]'::json)
    FROM schema_migrations),
  'role_settings',(SELECT coalesce(json_agg(json_build_object('role',s.setrole,
    'settings',s.setconfig) ORDER BY s.setrole),'[]'::json) FROM pg_db_role_setting s
    WHERE s.setdatabase=(SELECT oid FROM pg_database WHERE datname=current_database())),
  'auto_explain_parameter_acl',(SELECT paracl::text FROM pg_parameter_acl
    WHERE parname='auto_explain.log_min_duration'),
  'queue_acl',(SELECT relacl::text FROM pg_class WHERE oid='public.finance_validation_queue'::regclass),
  'clients',(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()
    AND backend_type='client backend' AND pid<>pg_backend_pid())
)::text;
'@
  return (Invoke-QaSql $sql | ConvertFrom-Json)
}

function Assert-QaIdentity($state,[string]$Phase) {
  $id = $state.identity
  if ($id.database -ne 'gestor_futebol_test' -or $id.role -ne 'postgres' -or
      $id.port -ne 5434 -or $id.address -ne '127.0.0.1' -or $id.cluster -ne $cluster -or
      $id.owner -ne 'futebas_migrator' -or $id.marker -ne 'futebas:task-004:test' -or
      ([string]$id.data_directory).Replace('\','/') -ne $data.Replace('\','/') -or
      -not $id.postmaster_start) { throw "$Phase QA5434 identity mismatch" }
}

function Assert-Inventory($state,[string]$Phase) {
  Assert-QaIdentity $state $Phase
  if ($state.counts.accounts -ne 0 -or $state.counts.saves -ne 0 -or
      $state.counts.worlds -ne 0 -or $state.counts.copies -ne 0 -or
      $state.counts.jobs -ne 0 -or $state.counts.queue -ne 0 -or $state.counts.arm -ne 0 -or
      $state.clients -ne 0) { throw "$Phase QA5434 is not empty and exclusive" }
  if ($state.catalog.players -ne 78405 -or $state.catalog.clubs -ne 3326 -or
      $state.catalog.matches -ne 8232 -or $state.catalog.countries -ne 96 -or
      $state.catalog.divisions -ne 200 -or $state.catalog.active -ne 1) {
    throw "$Phase official catalog mismatch"
  }
  $versions = @($state.catalog_versions)
  $officialRows = @($versions | Where-Object { $_.sha -eq $catalog })
  if ($versions.Count -lt 1 -or $officialRows.Count -ne 1 -or
      $officialRows[0].status -ne 'complete' -or -not $officialRows[0].active -or
      @($versions | Where-Object { $_.sha -ne $catalog -and ($_.active -or $_.status -ne 'complete') }).Count -ne 0) {
    throw "$Phase official catalog is not uniquely active or preexisting fixtures changed state"
  }
  $files = @(Get-ChildItem -LiteralPath (Join-Path $project 'backend/migrations') -File |
    Where-Object { $_.Name -match '^\d{4}_.+\.sql$' })
  $applied = @($state.migrations)
  $has0054 = $applied.Count -eq 54 -and
    $applied[-1].version -eq '0054_finance_validation_insert_settlement_coverage'
  $validMigrationState = if ($Phase -eq 'Preflight') {
    ($applied.Count -eq 53 -and $applied[-1].version -eq '0053_recovery_chunk_limit') -or $has0054
  } else { $has0054 }
  if ($files.Count -ne 54 -or -not $validMigrationState) { throw "$Phase migration set mismatch" }
  $byVersion = @{}
  foreach ($row in $applied) { $byVersion[[string]$row.version] = [string]$row.checksum }
  foreach ($file in $files) {
    $version = [IO.Path]::GetFileNameWithoutExtension($file.Name)
    if ($Phase -eq 'Preflight' -and $version -eq '0054_finance_validation_insert_settlement_coverage' -and
        -not $byVersion.ContainsKey($version)) {
      continue
    }
    $checksum = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    if (-not $byVersion.ContainsKey($version) -or $byVersion[$version].ToLowerInvariant() -ne $checksum) {
      throw "$Phase migration checksum mismatch: $version"
    }
  }
}

try {
  if (-not (Test-Path -LiteralPath $project -PathType Container) -or
      -not (Test-Path -LiteralPath $test -PathType Leaf) -or
      -not (Test-Path -LiteralPath $psql -PathType Leaf) -or
      -not (Test-Path -LiteralPath $pgCtl -PathType Leaf)) {
    throw 'QA project/script/PostgreSQL executable path mismatch'
  }
  $node = (Get-Command node.exe -ErrorAction Stop).Source
  if ((Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash -ne $baselineHash) {
    throw 'QA5434 HBA baseline hash mismatch; trust not applied'
  }
  $originalHba = [IO.File]::ReadAllText($hba)
  if ($originalHba -notmatch '(?m)^host\s+all\s+all\s+127\.0\.0\.1/32\s+scram-sha-256\s*$' -or
      $originalHba -match '(?m)^host\s+gestor_futebol_test\s+.*\s+trust\s*$') {
    throw 'QA5434 HBA baseline rule mismatch; trust not applied'
  }
  $hbaBackup = Join-Path $runDir 'pg_hba.original.conf'
  [IO.File]::WriteAllText($hbaBackup,$originalHba)
  if ((Get-FileHash -LiteralPath $hbaBackup -Algorithm SHA256).Hash -ne $baselineHash) {
    throw 'QA5434 HBA backup mismatch; trust not applied'
  }
  # All connection passwords below are dummy values usable only during this local trust window.
  $env:PGPASSWORD = $dummy
  $env:TEST_DATABASE_URL = "postgresql://futebas_app:$dummy@127.0.0.1:5434/gestor_futebol_test"
  $env:TEST_MIGRATOR_DATABASE_URL = "postgresql://futebas_migrator:$dummy@127.0.0.1:5434/gestor_futebol_test"
  $env:DATABASE_URL = $env:TEST_DATABASE_URL
  $env:MIGRATOR_DATABASE_URL = $env:TEST_MIGRATOR_DATABASE_URL
  $env:DATABASE_ADMIN_URL = "postgresql://postgres:$dummy@127.0.0.1:5434/gestor_futebol_test"
  $env:FUTEBAS_RUNTIME_PASSWORD = $dummy
  $env:FUTEBAS_MIGRATOR_PASSWORD = $dummy
  # Explicit values keep a local .env from re-enabling unrelated diagnostic modes.
  $env:FUTEBAS_QA_PROFILE_APPNAME = ''
  $env:FUTEBAS_QA_AUTO_EXPLAIN = '0'
  $env:WORLD_TIME_TRACE_COMMIT_DATE = ''
  $env:WORLD_TIME_EXCLUSIVE_QA_WINDOW = '0'
  $env:WORLD_TIME_FUNCTION_STATS = '0'
  $env:WORLD_TIME_CLEAN_PROFILE = '0'
  $env:WORLD_TIME_PROFILE_MAX_STEPS = ''
  $env:WORLD_TIME_EXPECTED_PORT = '5434'
  $env:WORLD_TIME_EXPECTED_CLUSTER = $cluster
  $env:FUTEBAS_QA_CLEANUP_FINANCE_0054 = '1'

  if ((Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash -ne $baselineHash) {
    throw 'QA5434 HBA changed before trust setup'
  }
  $temporaryText = "host gestor_futebol_test postgres,futebas_app,futebas_migrator 127.0.0.1/32 trust$([Environment]::NewLine)" + $originalHba
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    $temporaryHash = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($temporaryText)))).Replace('-','')
  } finally { $sha.Dispose() }
  $hbaTouched = $true
  [IO.File]::WriteAllText($hba,$temporaryText)
  if ((Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash -ne $temporaryHash) {
    throw 'QA5434 temporary HBA content differs from bytes written by this wrapper'
  }
  & $pgCtl reload -D $data | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'QA5434 temporary HBA reload failed' }

  $pre = Read-Inventory
  Assert-Inventory $pre 'Preflight'
  $baselineShas = @($pre.catalog_versions | ForEach-Object { [string]$_.sha })
  if ($baselineShas.Count -ne @($baselineShas | Sort-Object -Unique).Count -or
      @($baselineShas | Where-Object { $_ -notmatch '^[a-f0-9]{64}$' }).Count -ne 0) {
    throw 'Preflight catalog SHA inventory is ambiguous'
  }
  $env:FUTEBAS_QA_BASELINE_CATALOG_SHAS = $baselineShas -join ','
  $pre | ConvertTo-Json -Depth 7 | Set-Content -LiteralPath (Join-Path $runDir 'preflight.json') -Encoding utf8
  $preflightVerified = $true

  $stdout = Join-Path $runDir 'vitest.stdout.log'
  $stderr = Join-Path $runDir 'vitest.stderr.log'
  $startInfo = [Diagnostics.ProcessStartInfo]::new()
  $startInfo.FileName = $node
  $startInfo.Arguments = '--env-file-if-exists=.env node_modules/vitest/vitest.mjs run backend/tests/integration/finance-ledger.integration.test.ts -t "TASK-024 0054:"'
  $startInfo.WorkingDirectory = $project
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  $process = [Diagnostics.Process]::new()
  $process.StartInfo = $startInfo
  $started = [DateTime]::UtcNow
  if (-not $process.Start()) { throw 'QA 0054 focal runner did not start' }
  $stdoutTask = $process.StandardOutput.ReadToEndAsync()
  $stderrTask = $process.StandardError.ReadToEndAsync()
  $runnerExited = $process.WaitForExit(900000)
  if (-not $runnerExited) {
    $watchdogTimedOut = $true
    & taskkill.exe /PID $process.Id /T /F | Out-Null
    $killExitCode = $LASTEXITCODE
    $runnerExited = $process.WaitForExit(30000)
    if (-not $runnerExited -or $killExitCode -ne 0) {
      throw "QA E2 watchdog could not confirm termination of runner process tree PID $($process.Id)"
    }
  }
  if (-not $stdoutTask.Wait(30000) -or -not $stderrTask.Wait(30000)) {
    throw 'QA 0054 runner output streams did not close within 30 seconds'
  }
  [IO.File]::WriteAllText($stdout,$stdoutTask.GetAwaiter().GetResult())
  [IO.File]::WriteAllText($stderr,$stderrTask.GetAwaiter().GetResult())
  $observedExitCode = $process.ExitCode
  if ($null -eq $observedExitCode -or $observedExitCode -isnot [int]) {
    throw 'QA 0054 runner exit code unavailable; refusing to infer success'
  }
  $testExitCode = $observedExitCode
  [pscustomobject]@{ startedUtc=$started.ToString('o'); finishedUtc=[DateTime]::UtcNow.ToString('o');
    exitCode=$testExitCode; test='finance-ledger.integration.test.ts'; filter='TASK-024 0054:' } |
    ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $runDir 'vitest-result.json') -Encoding utf8
  if ($watchdogTimedOut) { throw 'QA 0054 watchdog stopped runner after 15 minutes' }
  if ($testExitCode -ne 0) { throw "QA 0054 focal test failed (exit $testExitCode)" }
} catch {
  $operationError = $_.Exception.Message
} finally {
  if ($hbaTouched) {
    try {
      $post = Read-Inventory
      if ($preflightVerified) {
        Assert-Inventory $post 'Postflight'
        $preMigrationsJson = ConvertTo-Json -InputObject $pre.migrations -Compress -Depth 5
        $postMigrationsJson = ConvertTo-Json -InputObject $post.migrations -Compress -Depth 5
        $postPriorMigrationsJson = ConvertTo-Json -InputObject @($post.migrations | Select-Object -First 53) -Compress -Depth 5
        $migrationMismatch = if ($pre.migrations.Count -eq 54) {
          $postMigrationsJson -ne $preMigrationsJson
        } else {
          $post.migrations.Count -ne 54 -or $postPriorMigrationsJson -ne $preMigrationsJson
        }
        if ($post.identity.postmaster_start -ne $pre.identity.postmaster_start -or
            (ConvertTo-Json -InputObject $post.catalog -Compress) -ne (ConvertTo-Json -InputObject $pre.catalog -Compress) -or
            (ConvertTo-Json -InputObject $post.catalog_versions -Compress -Depth 7) -ne
              (ConvertTo-Json -InputObject $pre.catalog_versions -Compress -Depth 7) -or
            $migrationMismatch -or
            (ConvertTo-Json -InputObject $post.role_settings -Compress -Depth 5) -ne
              (ConvertTo-Json -InputObject $pre.role_settings -Compress -Depth 5) -or
            $post.auto_explain_parameter_acl -ne $pre.auto_explain_parameter_acl -or
            $post.queue_acl -ne $pre.queue_acl) {
          throw 'Postflight cluster/catalog/earlier migrations/role ACL changed'
        }
        $post | ConvertTo-Json -Depth 7 | Set-Content -LiteralPath (Join-Path $runDir 'postflight.json') -Encoding utf8
        $postflightVerified = $true
      } else {
        [pscustomobject]@{ reason='preflight aborted before Node fixture'; inventory=$post } |
          ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $runDir 'preflight-abort-postflight.json') -Encoding utf8
        $abortPostflightRecorded = $true
      }
    } catch { $restoreErrors.Add('Postflight verification failed: ' + $_.Exception.Message) }
    try {
      $beforeRestoreHash = (Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash
      if ($beforeRestoreHash -ne $temporaryHash) {
        throw "QA5434 HBA changed during diagnostic window; preserving current file (expected temporary $temporaryHash, observed $beforeRestoreHash)"
      }
      [IO.File]::WriteAllText($hba,$originalHba)
      & $pgCtl reload -D $data | Out-Null
      if ($LASTEXITCODE -ne 0) { throw 'QA5434 HBA restore reload failed' }
    } catch { $restoreErrors.Add('HBA restore failed: ' + $_.Exception.Message) }
  }
  try {
    $restoredHash = (Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash
    if ($restoredHash -ne $baselineHash) { throw 'QA5434 HBA hash not restored' }
  } catch { $restoreErrors.Add('HBA baseline verification failed: ' + $_.Exception.Message) }
  foreach ($name in $envNames) {
    try { [Environment]::SetEnvironmentVariable($name,$envBefore[$name],'Process') }
    catch { $restoreErrors.Add("Environment restore failed for $name`: " + $_.Exception.Message) }
  }
}

$result = [pscustomobject]@{ outputDirectory=$runDir; testExitCode=$testExitCode;
  operationError=$operationError; restoreErrors=@($restoreErrors.ToArray()); watchdogTimedOut=$watchdogTimedOut;
  preflight=$preflightVerified; postflight=$postflightVerified;
  preflightAbortPostflightRecorded=$abortPostflightRecorded;
  hbaExpectedHash=$baselineHash; hbaTemporaryHash=$temporaryHash;
  hbaBeforeRestoreHash=$beforeRestoreHash; hbaRestoredHash=$restoredHash }
$result | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $runDir 'result.json') -Encoding utf8
if ($operationError -or $restoreErrors.Count -gt 0 -or $testExitCode -ne 0 -or -not $postflightVerified) {
  [pscustomobject]@{ outputDirectory=$runDir; operationError=$operationError;
    restoreErrors=@($restoreErrors.ToArray()); hbaExpectedHash=$baselineHash; hbaObservedHash=$restoredHash;
    hbaTemporaryHash=$temporaryHash; hbaBeforeRestoreHash=$beforeRestoreHash;
    hbaBaselineBackup=(Join-Path $runDir 'pg_hba.original.conf');
    requiredAction='Verify exact QA5434 identity and inventory before any manual cleanup or HBA repair; preserve this run directory.' } |
    ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $runDir 'recovery-needed.json') -Encoding utf8
  throw "QA 0054 focal test did not finish safely; inspect $runDir\recovery-needed.json"
}
$result | ConvertTo-Json -Depth 6
