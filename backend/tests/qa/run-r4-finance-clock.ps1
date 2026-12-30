[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Tree,
  [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$ExpectedSha,
  [Parameter(Mandatory)][ValidateSet(55457,55458,55462)][int]$Port,
  [Parameter(Mandatory)][string]$Manifest,
  [Parameter(Mandatory)][string]$OutputDirectory,
  [Parameter(Mandatory)][ValidatePattern('^r4-[a-z0-9-]+$')][string]$Label,
  [switch]$FinancialOverlap,
  [switch]$CompiledProjection
)

$ErrorActionPreference = 'Stop'
$treePath = (Resolve-Path -LiteralPath $Tree).Path
$outputPath = (Resolve-Path -LiteralPath $OutputDirectory).Path
$manifestPath = (Resolve-Path -LiteralPath $Manifest).Path
if (!$manifestPath.EndsWith('.private.json') -or (Test-Path -LiteralPath (Join-Path $treePath '.env'))) {
  throw 'A prova requer manifesto QA privado e checkout com ambiente explícito'
}

Push-Location -LiteralPath $treePath
try {
  if ((git rev-parse HEAD).Trim() -ne $ExpectedSha) { throw 'SHA medido divergente' }
  git diff --quiet HEAD -- backend/src frontend/src
  if ($LASTEXITCODE) { throw 'Código do produto no checkout difere do SHA medido' }
  foreach ($qaRole in @(@('TEST_DATABASE_URL','futebas_app'),@('TEST_MIGRATOR_DATABASE_URL','futebas_migrator'))) {
    $uri = [Uri][Environment]::GetEnvironmentVariable($qaRole[0])
    if ($uri.Host -ne '127.0.0.1' -or $uri.Port -ne $Port -or $uri.AbsolutePath -ne '/gestor_futebol_test' -or
        ($uri.UserInfo.Split(':',2)[0]) -ne $qaRole[1]) { throw 'Destino QA divergente' }
  }

  $env:E2E_API_PORT = [string](4395 + $Port - 55457)
  $env:E2E_WEB_PORT = [string](5395 + $Port - 55457)
  if (Get-NetTCPConnection -State Listen -LocalPort ([int]$env:E2E_API_PORT),([int]$env:E2E_WEB_PORT) -ErrorAction SilentlyContinue) {
    throw 'Porta web de QA já ocupada'
  }
  $env:E2E_USE_OFFICIAL_CATALOG = '1'
  $env:E2E_RETAIN_TEST_ACCOUNTS = '1'
  $env:FUTEBAS_AI_PREPARE_BACKGROUND = '0'
  $env:FUTEBAS_QA_TRACE_WORLD_QUEUE = '1'
  $env:FUTEBAS_TASK029_FINANCIAL_LOAD = if ($FinancialOverlap) { '1' } else { '0' }
  $env:FUTEBAS_QA_COMPILED_PROJECTION = if ($CompiledProjection) { '1' } else { '0' }
  if ($CompiledProjection) {
    node node_modules/typescript/bin/tsc -p backend/tsconfig.qa-match-clock.json
    if ($LASTEXITCODE) { throw 'Falha na compilação do executor de QA' }
  }
  $env:FUTEBAS_TASK029_CLOCK_MANIFEST = $manifestPath
  $env:FUTEBAS_TASK029_CLOCK_OUTPUT = Join-Path $outputPath "clock-$Label-browser.json"
  $env:E2E_C5_STAGE_LOG_PATH = Join-Path $outputPath "clock-$Label-worker.ndjson"
  $env:FUTEBAS_E2E_HTTP_LOG = Join-Path $outputPath "clock-$Label-http.ndjson"
  $log = Join-Path $outputPath "clock-$Label-browser.log"
  $artifacts = Join-Path $outputPath "clock-$Label-e2e"
  $spec = Join-Path $treePath 'frontend/tests/e2e/t029-clock-reference-local.spec.ts'
  $template = Join-Path $PSScriptRoot '../../../frontend/tests/manual/task029-clock-reference.spec.ts'
  foreach($path in $spec,$log,$artifacts,$env:FUTEBAS_TASK029_CLOCK_OUTPUT,$env:E2E_C5_STAGE_LOG_PATH,$env:FUTEBAS_E2E_HTTP_LOG) {
    if (Test-Path -LiteralPath $path) { throw 'Artefato da prova já existe, escolha outro rótulo' }
  }
  $content = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $template).Path)
  [IO.File]::WriteAllText($spec,$content,[Text.UTF8Encoding]::new($false))
  try {
    $ErrorActionPreference = 'Continue'
    npm.cmd run test:e2e -- t029-clock-reference-local.spec.ts --output $artifacts > $log 2>&1
    $result = $LASTEXITCODE
    if ($result) { throw "Chromium de QA falhou com código $result. Originais locais em $outputPath" }
    Write-Output "Chromium QA executado em $ExpectedSha. Artefatos locais em $outputPath"
  } finally {
    if (Test-Path -LiteralPath $spec) {
      if ([IO.File]::ReadAllText($spec) -eq $content) { Remove-Item -LiteralPath $spec }
    }
  }
} finally {
  Pop-Location
}
