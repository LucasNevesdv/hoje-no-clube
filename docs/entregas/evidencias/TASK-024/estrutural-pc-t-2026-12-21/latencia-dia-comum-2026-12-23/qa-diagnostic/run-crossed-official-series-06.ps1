$ErrorActionPreference = 'Stop'
$project = 'C:\Pj\FUTEBAS'
$data = 'C:\Users\user\AppData\Local\FUTEBAS\qa-task024-2026-12-22-5434'
$hba = Join-Path $data 'pg_hba.conf'
$pgCtl = 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$baselineHbaHash = '31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647'
$cluster = '7722108184948354668'
$catalog = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'
$runDir = Join-Path $PSScriptRoot ('series-06-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -ItemType Directory -Path $runDir -ErrorAction Stop | Out-Null
$dummy = 'qa-local-trust-only'
$envNames = @('PGPASSWORD','TEST_DATABASE_URL','TEST_MIGRATOR_DATABASE_URL','DATABASE_URL','MIGRATOR_DATABASE_URL',
  'DATABASE_ADMIN_URL','FUTEBAS_RUNTIME_PASSWORD','FUTEBAS_MIGRATOR_PASSWORD','WORLD_TIME_EXPECTED_PORT',
  'WORLD_TIME_EXPECTED_CLUSTER','E2E_USE_OFFICIAL_CATALOG','WORLD_TIME_CALENDAR_TYPE','E2E_DIAGNOSTICS',
  'E2E_C5_STAGE_LOG_PATH','WORLD_TIME_TRACE_COMMIT_DATE','WORLD_TIME_FUNCTION_STATS','FUTEBAS_QA_AUTO_EXPLAIN',
  'FUTEBAS_QA_PROFILE_APPNAME','WORLD_TIME_CLEAN_PROFILE','WORLD_TIME_PROFILE_MAX_STEPS')
$envBefore = @{}
foreach ($name in $envNames) { $envBefore[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
$originalHba = $null; $temporaryHbaHash = $null; $hbaTouched = $false
$pre = $null; $post = $null; $preflight = $false; $postflight = $false
$processExit = $null; $operationError = $null; $runnerTerminated = $true; $restoreErrors = [Collections.Generic.List[string]]::new()

function Invoke-QaSql([string]$Sql) {
  $out = & $psql -X -w -A -t -h 127.0.0.1 -p 5434 -U postgres -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $Sql
  if ($LASTEXITCODE -ne 0) { throw "QA5434 SQL failed (exit $LASTEXITCODE)" }
  return ($out | Out-String).Trim()
}

function Read-QaInventory {
  $sql = @'
SELECT json_build_object(
 'identity',json_build_object('db',current_database(),'role',current_user,'port',inet_server_port(),
  'address',host(inet_server_addr()),'cluster',(SELECT system_identifier::text FROM pg_control_system()),
  'data_directory',current_setting('data_directory'),'owner',(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()),
  'marker',(SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()),
  'postmaster_start',pg_postmaster_start_time()::text),
 'counts',json_build_object('accounts',(SELECT count(*) FROM accounts),'saves',(SELECT count(*) FROM saves),
  'worlds',(SELECT count(*) FROM save_worlds),'copies',(SELECT count(*) FROM save_recovery_copies),
  'jobs',(SELECT count(*) FROM save_world_advance_jobs),'queue',(SELECT count(*) FROM finance_validation_queue),
  'arm',(SELECT count(*) FROM finance_validation_arm)),
 'catalog',json_build_object(
  'players',(SELECT count(*) FROM catalog_players WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
  'clubs',(SELECT count(*) FROM catalog_clubs WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
  'matches',(SELECT count(*) FROM catalog_world_match_templates WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
  'countries',(SELECT count(*) FROM catalog_countries WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
  'divisions',(SELECT count(*) FROM catalog_divisions WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'),
  'active',(SELECT count(*) FROM catalog_import_versions WHERE source_sha256='d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987' AND is_active),
  'versions',(SELECT coalesce(json_agg(json_build_object('row',row_to_json(v),
    'counts',json_build_object(
      'countries',(SELECT count(*) FROM catalog_countries c WHERE c.source_sha256=v.source_sha256),
      'divisions',(SELECT count(*) FROM catalog_divisions d WHERE d.source_sha256=v.source_sha256),
      'clubs',(SELECT count(*) FROM catalog_clubs c WHERE c.source_sha256=v.source_sha256),
      'players',(SELECT count(*) FROM catalog_players p WHERE p.source_sha256=v.source_sha256),
      'matches',(SELECT count(*) FROM catalog_world_match_templates m WHERE m.source_sha256=v.source_sha256),
      'base_versions',(SELECT count(*) FROM catalog_world_base_versions b WHERE b.source_sha256=v.source_sha256))) ORDER BY v.source_sha256),'[]'::json)
    FROM catalog_import_versions v)),
 'migrations',(SELECT coalesce(json_agg(json_build_object('version',version,'checksum',checksum) ORDER BY version),'[]'::json) FROM schema_migrations),
 'clients',(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid())
)::text;
'@
  return (Invoke-QaSql $sql | ConvertFrom-Json)
}

function Assert-QaInventory($state,[string]$phase) {
 $id=$state.identity
 if ($id.db -ne 'gestor_futebol_test' -or $id.role -ne 'postgres' -or $id.port -ne 5434 -or
     $id.address -ne '127.0.0.1' -or $id.cluster -ne $cluster -or $id.owner -ne 'futebas_migrator' -or
     $id.marker -ne 'futebas:task-004:test' -or ([string]$id.data_directory).Replace('\','/') -ne $data.Replace('\','/') -or
     -not $id.postmaster_start) { throw "$phase QA5434 identity mismatch" }
 if ($state.counts.accounts -ne 0 -or $state.counts.saves -ne 0 -or $state.counts.worlds -ne 0 -or
     $state.counts.copies -ne 0 -or $state.counts.jobs -ne 0 -or $state.counts.queue -ne 0 -or
     $state.counts.arm -ne 0 -or $state.clients -ne 0) { throw "$phase QA5434 is not empty/exclusive" }
 if ($state.catalog.players -ne 78405 -or $state.catalog.clubs -ne 3326 -or $state.catalog.matches -ne 8232 -or
     $state.catalog.countries -ne 96 -or $state.catalog.divisions -ne 200 -or $state.catalog.active -ne 1) {
   throw "$phase official catalog mismatch"
 }
 $files=@(Get-ChildItem -LiteralPath (Join-Path $project 'backend/migrations') -File | Where-Object Name -Match '^\d{4}_.+\.sql$')
 $applied=@($state.migrations)
 if ($files.Count -ne 54 -or $applied.Count -ne 54 -or $applied[-1].version -ne '0054_finance_validation_insert_settlement_coverage') {
   throw "$phase migration set mismatch"
 }
 $byVersion=@{}; foreach ($row in $applied) { $byVersion[[string]$row.version]=[string]$row.checksum }
 foreach ($file in $files) {
   $version=[IO.Path]::GetFileNameWithoutExtension($file.Name)
   $checksum=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
   if (-not $byVersion.ContainsKey($version) -or $byVersion[$version].ToLowerInvariant() -ne $checksum) {
     throw "$phase migration checksum mismatch: $version"
   }
 }
}

try {
 if ((Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash -ne $baselineHbaHash) { throw 'HBA baseline hash mismatch' }
 $originalHba=[IO.File]::ReadAllText($hba)
 if ($originalHba -notmatch '(?m)^host\s+all\s+all\s+127\.0\.0\.1/32\s+scram-sha-256\s*$' -or
     $originalHba -match '(?m)^host\s+gestor_futebol_test\s+.*\s+trust\s*$') { throw 'HBA baseline rule mismatch' }
 [IO.File]::WriteAllText((Join-Path $runDir 'pg_hba.original.conf'),$originalHba)
 if ((Get-FileHash -LiteralPath (Join-Path $runDir 'pg_hba.original.conf') -Algorithm SHA256).Hash -ne $baselineHbaHash) { throw 'HBA backup hash mismatch' }
 $env:PGPASSWORD=$dummy
 $env:TEST_DATABASE_URL="postgresql://futebas_app:$dummy@127.0.0.1:5434/gestor_futebol_test"
 $env:TEST_MIGRATOR_DATABASE_URL="postgresql://futebas_migrator:$dummy@127.0.0.1:5434/gestor_futebol_test"
 $env:DATABASE_URL=$env:TEST_DATABASE_URL; $env:MIGRATOR_DATABASE_URL=$env:TEST_MIGRATOR_DATABASE_URL
 $env:DATABASE_ADMIN_URL="postgresql://postgres:$dummy@127.0.0.1:5434/gestor_futebol_test"
 $env:FUTEBAS_RUNTIME_PASSWORD=$dummy; $env:FUTEBAS_MIGRATOR_PASSWORD=$dummy
 $env:WORLD_TIME_EXPECTED_PORT='5434'; $env:WORLD_TIME_EXPECTED_CLUSTER=$cluster
 $env:E2E_USE_OFFICIAL_CATALOG='1'; $env:WORLD_TIME_CALENDAR_TYPE='crossed'; $env:E2E_DIAGNOSTICS='0'
 $env:E2E_C5_STAGE_LOG_PATH=Join-Path $runDir 'worker-stages.jsonl'
 $env:WORLD_TIME_TRACE_COMMIT_DATE=''; $env:WORLD_TIME_FUNCTION_STATS='0'; $env:FUTEBAS_QA_AUTO_EXPLAIN='0'
 $env:FUTEBAS_QA_PROFILE_APPNAME=''; $env:WORLD_TIME_CLEAN_PROFILE='0'; $env:WORLD_TIME_PROFILE_MAX_STEPS=''

 $temporaryHba="host gestor_futebol_test postgres,futebas_app,futebas_migrator 127.0.0.1/32 trust$([Environment]::NewLine)"+$originalHba
 $sha=[Security.Cryptography.SHA256]::Create(); try { $hashBytes=$sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($temporaryHba)); $temporaryHbaHash=([BitConverter]::ToString($hashBytes)).Replace('-','') } finally { $sha.Dispose() }
  if ((Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash -ne $baselineHbaHash) { throw 'HBA changed immediately before trust write' }
  $hbaTouched=$true; [IO.File]::WriteAllText($hba,$temporaryHba)
 if ((Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash -ne $temporaryHbaHash) { throw 'Temporary HBA hash mismatch' }
 & $pgCtl reload -D $data | Out-Null; if ($LASTEXITCODE -ne 0) { throw 'Temporary QA HBA reload failed' }
 $pre=Read-QaInventory; Assert-QaInventory $pre 'Preflight'; $preflight=$true
 $pre | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $runDir 'preflight.json') -Encoding utf8

 $stdout=Join-Path $runDir 'e2e.stdout.log'; $stderr=Join-Path $runDir 'e2e.stderr.log'; $pwout=Join-Path $runDir 'playwright-results'
 New-Item -ItemType Directory -Path $pwout | Out-Null
 $npm=(Get-Command npm.cmd -ErrorAction Stop).Source
 $args=@('run','test:e2e','--','frontend/tests/e2e/task024-c5.spec.ts','--workers=1','--output',$pwout)
 $startInfo=[Diagnostics.ProcessStartInfo]::new(); $startInfo.FileName=$npm; $startInfo.Arguments=$args -join ' '
 $startInfo.WorkingDirectory=$project; $startInfo.UseShellExecute=$false; $startInfo.CreateNoWindow=$true
 $startInfo.RedirectStandardOutput=$true; $startInfo.RedirectStandardError=$true
  $process=[Diagnostics.Process]::new(); $process.StartInfo=$startInfo; $started=[DateTime]::UtcNow
 if (-not $process.Start()) { throw 'npm E2E did not start' }
  $runnerTerminated=$false
 $outTask=$process.StandardOutput.ReadToEndAsync(); $errTask=$process.StandardError.ReadToEndAsync()
  if (-not $process.WaitForExit(1800000)) {
    $killOutput=& taskkill.exe /PID $process.Id /T /F 2>&1; $killExit=$LASTEXITCODE
    $rootExited=$process.WaitForExit(30000)
    if ($killExit -ne 0 -or -not $rootExited) { $runnerTerminated=$false; throw "E2E watchdog could not confirm process-tree termination (taskkill=$killExit rootExited=$rootExited): $killOutput" }
    $runnerTerminated=$true
    throw "E2E watchdog stopped runner after 30 minutes (taskkill=$killExit)"
  }
  $runnerTerminated=$true
 [IO.File]::WriteAllText($stdout,$outTask.GetAwaiter().GetResult()); [IO.File]::WriteAllText($stderr,$errTask.GetAwaiter().GetResult())
 $processExit=$process.ExitCode
 [pscustomobject]@{startedUtc=$started.ToString('o');finishedUtc=[DateTime]::UtcNow.ToString('o');exitCode=$processExit;command='npm run test:e2e -- frontend/tests/e2e/task024-c5.spec.ts --workers=1 --output <runDir>/playwright-results';diagnostics='off';trace='off';functionStats='off'} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $runDir 'run.json') -Encoding utf8
} catch { $operationError=$_.Exception.Message }
finally {
  if ($hbaTouched -and -not $runnerTerminated) {
    $restoreErrors.Add('Runner termination was not confirmed; preserving HBA and QA state for recovery')
  }
  if ($hbaTouched -and $runnerTerminated) {
   try {
     $post=Read-QaInventory
      if ($preflight) {
        Assert-QaInventory $post 'Postflight'
        if ((ConvertTo-Json -InputObject $pre.catalog -Depth 8 -Compress) -ne (ConvertTo-Json -InputObject $post.catalog -Depth 8 -Compress)) { throw 'Catalog versions or counts changed during E2E' }
        $postflight=$true; $post | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $runDir 'postflight.json') -Encoding utf8
      }
   } catch { $restoreErrors.Add('Postflight failed: '+$_.Exception.Message) }
   try {
     $current=(Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash
     if ($current -ne $temporaryHbaHash) { throw "HBA changed during run; preserving current file ($current)" }
     [IO.File]::WriteAllText($hba,$originalHba); & $pgCtl reload -D $data | Out-Null
     if ($LASTEXITCODE -ne 0) { throw 'HBA restore reload failed' }
   } catch { $restoreErrors.Add('HBA restore failed: '+$_.Exception.Message) }
 }
 foreach ($name in $envNames) { [Environment]::SetEnvironmentVariable($name,$envBefore[$name],'Process') }
}
$restoredHash=(Get-FileHash -LiteralPath $hba -Algorithm SHA256).Hash
$result=[pscustomobject]@{runDir=$runDir;exitCode=$processExit;operationError=$operationError;restoreErrors=@($restoreErrors.ToArray());preflight=$preflight;postflight=$postflight;hbaBaseline=$baselineHbaHash;hbaRestored=$restoredHash}
$result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $runDir 'result.json') -Encoding utf8
if ($restoredHash -ne $baselineHbaHash -or $operationError -or $restoreErrors.Count -gt 0 -or -not $preflight -or -not $postflight -or $processExit -ne 0) { throw "E2E QA did not complete safely; inspect $runDir" }
$result | ConvertTo-Json -Depth 5
