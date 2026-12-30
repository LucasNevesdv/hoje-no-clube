[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$BaselineTree,
  [Parameter(Mandatory)][string]$CandidateTree,
  [Parameter(Mandatory)][string]$EvidenceTree,
  [Parameter(Mandatory)][string]$QaContext,
  [Parameter(Mandatory)][string]$OutputDirectory,
  [Parameter(Mandatory)][string]$ReservationMarker,
  [string]$RunId = 'lifecycle-f145'
)

$ErrorActionPreference = 'Stop'
if ($RunId -notmatch '^lifecycle-[a-z0-9-]+$') { throw 'Rótulo de execução inválido' }
$lifecycleContext = (Resolve-Path -LiteralPath $QaContext).Path
$privateDirectory = (Resolve-Path -LiteralPath $OutputDirectory).Path
$lifecycleOutput = Join-Path $privateDirectory $RunId
$lifecycleSource = Join-Path $PSScriptRoot 'task029-career-lifecycle.local.spec.ts'
$lifecycleMarker = [IO.Path]::GetFullPath($ReservationMarker)
$sides = @{
  A = @{ Tree = (Resolve-Path -LiteralPath $BaselineTree).Path; Sha = '3a6044e26d4b622648159bb9659f04cda7724375'; Port = 55457; Cluster = '7724722903133410308'; Api = 4417; Web = 5417 }
  B = @{ Tree = (Resolve-Path -LiteralPath $CandidateTree).Path; Sha = 'f1452de6e777e53682280dba6c00bc701da1cd9a'; Port = 55458; Cluster = '7724723439810978440'; Api = 4418; Web = 5418 }
}
$repository = (git -C $EvidenceTree rev-parse --show-toplevel).Trim()
if ($LASTEXITCODE -ne 0 -or !$repository) { throw 'Repositório do reprodutor ausente' }
foreach ($checkout in $repository,$sides.A.Tree,$sides.B.Tree) {
  $checkoutPath = [IO.Path]::GetFullPath($checkout).TrimEnd('\','/')
  if ($privateDirectory -eq $checkoutPath -or $privateDirectory.StartsWith($checkoutPath + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) {
    throw 'Artefatos brutos precisam permanecer fora dos checkouts'
  }
}
$groups = @(
  @{ Alias='h2'; Side='A'; Trials='1' }, @{ Alias='g7'; Side='B'; Trials='1,2' },
  @{ Alias='m3'; Side='A'; Trials='2,3' }, @{ Alias='s5'; Side='B'; Trials='3' }
)
$specHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $lifecycleSource).Hash
if ($specHash -ne 'C89AAF7F370805D974367A796D87C1FCCB2F666F8F1EFA0625A3FDE5D4A05AB2') {
  throw 'O spec diverge dos bytes executados no parecer do QA'
}
if (Test-Path -LiteralPath $lifecycleOutput) { throw 'A execução privada já tem diretório' }
foreach ($side in $sides.Values) {
  if ((git -C $side.Tree rev-parse HEAD).Trim() -ne $side.Sha -or (Test-Path -LiteralPath (Join-Path $side.Tree '.env'))) {
    throw 'Checkout fora do SHA ou ambiente implícito'
  }
  git -C $side.Tree diff --quiet HEAD -- backend/src frontend/src
  if ($LASTEXITCODE) { throw 'Produto modificado no checkout do relógio' }
  if (Get-NetTCPConnection -State Listen -LocalPort $side.Api,$side.Web -ErrorAction SilentlyContinue) { throw 'Porta web de QA ocupada' }
}
New-Item -ItemType Directory -Path $lifecycleOutput | Out-Null
$encoding = [Text.UTF8Encoding]::new($false)
[IO.File]::WriteAllText((Join-Path $lifecycleOutput 'allocation.private.json'),(@{
  groups=$groups; specHash=$specHash; baseline=$sides.A.Sha; candidate=$sides.B.Sha
} | ConvertTo-Json -Depth 6),$encoding)

[IO.File]::Open($lifecycleMarker,[IO.FileMode]::CreateNew).Dispose()
try {
  Start-Sleep -Seconds 3
  foreach ($group in $groups) {
    $target = $sides[$group.Side]
    Push-Location -LiteralPath $target.Tree
    try {
      . $lifecycleContext $target.Port
      Confirm-Targets
      $env:E2E_API_PORT = [string]$target.Api
      $env:E2E_WEB_PORT = [string]$target.Web
      $env:E2E_USE_OFFICIAL_CATALOG = '1'
      $env:E2E_RETAIN_TEST_ACCOUNTS = '1'
      $env:E2E_DIAGNOSTICS = '0'
      $env:FUTEBAS_AI_PREPARE_BACKGROUND = '0'
      $env:FUTEBAS_R4_LIFE_PORT = [string]$target.Port
      $env:FUTEBAS_R4_LIFE_CLUSTER = $target.Cluster
      $env:FUTEBAS_R4_LIFE_TRIALS = $group.Trials
      $env:FUTEBAS_R4_LIFE_OUT = Join-Path $lifecycleOutput "$($group.Alias).json"
      $env:FUTEBAS_E2E_HTTP_LOG = Join-Path $lifecycleOutput "$($group.Alias)-http.ndjson"
      $spec = Join-Path $target.Tree 'frontend/tests/e2e/task029-career-lifecycle.local.spec.ts'
      if (Test-Path -LiteralPath $spec) { throw 'Spec temporário já existe no checkout' }
      Copy-Item -LiteralPath $lifecycleSource -Destination $spec
      try {
        $ErrorActionPreference = 'Continue'
        npm.cmd run test:e2e -- task029-career-lifecycle.local.spec.ts --output (Join-Path $lifecycleOutput "$($group.Alias)-artifacts") *> (Join-Path $lifecycleOutput "$($group.Alias)-browser.log")
        $code = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        if ($code) { throw "Prova interrompida no grupo $($group.Alias). Consulte o log privado." }
        if ((Get-Item -LiteralPath $env:FUTEBAS_E2E_HTTP_LOG).Length -ne 0) { throw 'HTTP 5xx observado' }
        Write-Output "Grupo $($group.Alias) concluído"
      } finally {
        if ((Test-Path -LiteralPath $spec) -and (Get-FileHash -Algorithm SHA256 -LiteralPath $spec).Hash -eq $specHash) {
          Remove-Item -LiteralPath $spec
        }
      }
    } finally {
      Pop-Location
    }
  }
} finally {
  Remove-Item -LiteralPath $lifecycleMarker
}
