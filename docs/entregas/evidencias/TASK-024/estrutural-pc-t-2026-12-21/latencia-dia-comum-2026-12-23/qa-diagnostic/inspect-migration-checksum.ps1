$ErrorActionPreference = 'Stop'
$dataDirectory = 'C:\Users\user\AppData\Local\FUTEBAS\qa-task024-2026-12-22-5434'
$hbaPath = Join-Path $dataDirectory 'pg_hba.conf'
$pgCtl = 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$migrationPath = 'C:\Pj\FUTEBAS\backend\migrations\0051_controlled_club_history.sql'
$baselineHbaHash = '31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647'

$observedHbaHash = (Get-FileHash -LiteralPath $hbaPath -Algorithm SHA256).Hash
if ($observedHbaHash -ne $baselineHbaHash) { throw '5434 HBA baseline mismatch; refusing connection setup' }
$originalHba = [IO.File]::ReadAllText($hbaPath)
$query = @'
SELECT json_build_object(
  'port', inet_server_port(),
  'cluster', (SELECT system_identifier::text FROM pg_control_system()),
  'database', current_database(),
  'owner', pg_get_userbyid((SELECT datdba FROM pg_database WHERE datname=current_database())),
  'marker', (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()),
  'accounts', (SELECT count(*) FROM accounts),
  'saves', (SELECT count(*) FROM saves),
  'save_worlds', (SELECT count(*) FROM save_worlds),
  'copies', (SELECT count(*) FROM save_recovery_copies),
  'jobs', (SELECT count(*) FROM save_world_advance_jobs),
  'applied_checksum', (SELECT checksum FROM schema_migrations WHERE version='0051_controlled_club_history'),
  'migrationChecksums', (SELECT json_agg(json_build_object('version',version,'checksum',checksum) ORDER BY version)
    FROM schema_migrations),
  'functions', (SELECT json_agg(json_build_object('name',p.proname,'arguments',pg_get_function_identity_arguments(p.oid),
    'definition',pg_get_functiondef(p.oid)) ORDER BY p.proname,pg_get_function_identity_arguments(p.oid))
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname=ANY(ARRAY['initialize_current_club','initialize_controlled_club_history',
      'protect_controlled_club_history','validate_current_club_history','stamp_ai_payroll_group',
      'stamp_ai_revenue_group','validate_ai_group_batch'])),
  'functionSettings', (SELECT json_agg(json_build_object('name',p.proname,'arguments',pg_get_function_identity_arguments(p.oid),
    'owner',pg_get_userbyid(p.proowner),'returns',pg_get_function_result(p.oid),'language',l.lanname,
    'volatility',p.provolatile,'strict',p.proisstrict,'securityDefiner',p.prosecdef,'settings',p.proconfig,'acl',p.proacl::text)
    ORDER BY p.proname,pg_get_function_identity_arguments(p.oid))
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
    WHERE n.nspname='public' AND p.proname=ANY(ARRAY['initialize_current_club','initialize_controlled_club_history',
      'protect_controlled_club_history','validate_current_club_history','stamp_ai_payroll_group',
      'stamp_ai_revenue_group','validate_ai_group_batch'])),
  'tableSettings', (SELECT json_agg(json_build_object('table',c.relname,'owner',pg_get_userbyid(c.relowner),
      'rowSecurity',c.relrowsecurity,'forceRowSecurity',c.relforcerowsecurity,'acl',c.relacl::text)
    ORDER BY c.relname)
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname=ANY(ARRAY['save_controlled_club_history','save_finance_ai_payroll_groups',
      'save_finance_ai_revenue_groups','saves','save_worlds'])),
  'triggers', (SELECT json_agg(json_build_object('table',c.relname,'name',t.tgname,'definition',pg_get_triggerdef(t.oid)) ORDER BY c.relname,t.tgname)
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND NOT t.tgisinternal AND (t.tgname=ANY(ARRAY['current_club_initial',
      'controlled_club_origin','controlled_club_history_immutable','saves_current_club_history_valid'])
      OR t.tgfoid IN (SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname='validate_ai_group_batch'))),
  'constraints', (SELECT json_agg(json_build_object('table',c.relname,'name',k.conname,'definition',pg_get_constraintdef(k.oid)) ORDER BY c.relname,k.conname)
    FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND (c.relname=ANY(ARRAY['saves','save_controlled_club_history','save_finance_ai_payroll_groups','save_finance_ai_revenue_groups'])
      OR k.conname LIKE '%current_club%')),
  'columns', (SELECT json_agg(json_build_object('table',c.relname,'column',a.attname,'type',format_type(a.atttypid,a.atttypmod),
      'not_null',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY c.relname,a.attnum)
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
    WHERE n.nspname='public' AND a.attnum>0 AND NOT a.attisdropped AND
      ((c.relname='saves' AND a.attname=ANY(ARRAY['current_club_id','control_epoch'])) OR
       (c.relname='save_finance_ai_payroll_groups' AND a.attname='control_epoch') OR
       (c.relname='save_finance_ai_revenue_groups' AND a.attname='control_epoch') OR
       c.relname='save_controlled_club_history')),
  'privileges', json_build_object(
    'tableSelect',has_table_privilege('futebas_app','save_controlled_club_history','SELECT'),
    'tableInsert',has_table_privilege('futebas_app','save_controlled_club_history','INSERT'),
    'tableUpdate',has_table_privilege('futebas_app','save_controlled_club_history','UPDATE'),
    'tableDelete',has_table_privilege('futebas_app','save_controlled_club_history','DELETE'),
    'functionExecute',has_function_privilege('futebas_app','validate_ai_group_batch()','EXECUTE'),
    'historyAcl',(SELECT relacl::text FROM pg_class WHERE oid='public.save_controlled_club_history'::regclass))
)::text;
'@
$trustRule = "host gestor_futebol_test all 127.0.0.1/32 trust" + [Environment]::NewLine
$reloadOk = $false
try {
  [IO.File]::WriteAllText($hbaPath, $trustRule + $originalHba)
  & $pgCtl reload -D $dataDirectory | Out-Null
  if ($LASTEXITCODE -ne 0) { throw '5434 HBA reload for guarded read-only query failed' }
  $reloadOk = $true
  $raw = & $psql -X -A -t -h 127.0.0.1 -p 5434 -U postgres -d gestor_futebol_test -v ON_ERROR_STOP=1 -c $query
  if ($LASTEXITCODE -ne 0) { throw 'read-only checksum query failed' }
  $identity = $raw | ConvertFrom-Json
  if ($identity.port -ne 5434 -or $identity.cluster -ne '7722108184948354668' -or
      $identity.database -ne 'gestor_futebol_test' -or $identity.owner -ne 'futebas_migrator' -or
      $identity.marker -ne 'futebas:task-004:test' -or $identity.accounts -ne 0 -or
      $identity.saves -ne 0 -or $identity.save_worlds -ne 0 -or $identity.copies -ne 0 -or $identity.jobs -ne 0) {
    throw 'QA identity or empty-data guard mismatch; no database mutation occurred'
  }
  $fileChecksum = (Get-FileHash -LiteralPath $migrationPath -Algorithm SHA256).Hash.ToLowerInvariant()
  [pscustomobject]@{
    queriedAtUtc = [DateTime]::UtcNow.ToString('o')
    identity = $identity
    fileChecksum = $fileChecksum
    checksumsMatch = $identity.applied_checksum -eq $fileChecksum
    queryMode = 'read-only SELECT; no migration execution'
  } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'migration-0051-checksum.json') -Encoding utf8
} finally {
  [IO.File]::WriteAllText($hbaPath, $originalHba)
  & $pgCtl reload -D $dataDirectory | Out-Null
}
$restoredHash = (Get-FileHash -LiteralPath $hbaPath -Algorithm SHA256).Hash
if ($restoredHash -ne $baselineHbaHash) { throw '5434 HBA did not restore to baseline' }
"HBA_RESTORED=$($restoredHash -eq $baselineHbaHash)"
