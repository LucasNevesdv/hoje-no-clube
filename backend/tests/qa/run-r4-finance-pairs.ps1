[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Prepare','Measure','Audit')][string]$Action,
  [Parameter(Mandatory)][ValidateSet('anual','cruzado-controle','cruzado-carga')][string]$Calendar,
  [Parameter(Mandatory)][string]$BaselineTree,
  [Parameter(Mandatory)][string]$CandidateTree,
  [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$CandidateSha,
  [ValidatePattern('^[a-f0-9]{40}$')][string]$PreparedCandidateSha,
  [Parameter(Mandatory)][string]$QaContext,
  [Parameter(Mandatory)][string]$OutputDirectory,
  [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]+$')][string]$Series,
  [string]$SourceManifest,
  [string]$ReservationMarker,
  [switch]$CompiledProjection
)

$ErrorActionPreference = 'Stop'
$output = (Resolve-Path -LiteralPath $OutputDirectory).Path
$context = (Resolve-Path -LiteralPath $QaContext).Path
$prefix = "r4-$Series-$Calendar"
$fixture = Join-Path $PSScriptRoot 'match-simulation-r3-clock-fixture.ts'
$oracle = Join-Path $PSScriptRoot 'match-simulation-r4-finance-oracle.mjs'
$runner = Join-Path $PSScriptRoot 'run-r4-finance-clock.ps1'
$seedStart = if ($Calendar -eq 'anual') { '2027-01-29' } else { '2027-07-29' }
$season = if ($Calendar -eq 'anual') { 'annual' } else { 'crossed' }
$sides = @{
  A = @{ Tree = (Resolve-Path -LiteralPath $BaselineTree).Path; Sha = '3a6044e26d4b622648159bb9659f04cda7724375'; Port = 55457; Cluster = '7724722903133410308' }
  B = @{ Tree = (Resolve-Path -LiteralPath $CandidateTree).Path; Sha = $CandidateSha; Port = 55458; Cluster = '7724723439810978440' }
}
foreach ($local in $sides.A.Tree,$sides.B.Tree,(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path) {
  if ($output -eq $local -or $output.StartsWith($local.TrimEnd('\') + '\',[StringComparison]::OrdinalIgnoreCase)) {
    throw 'Manifestos privados de QA precisam ficar fora dos worktrees'
  }
}

function Confirm-Checkout($side) {
  if ((git -C $side.Tree rev-parse HEAD).Trim() -ne $side.Sha) { throw 'SHA dos pares divergente' }
  git -C $side.Tree diff --quiet HEAD -- backend/src frontend/src
  if ($LASTEXITCODE) { throw 'Código de produto alterado no checkout de pares' }
}

function Save-Json([string]$path, $body) {
  if (Test-Path -LiteralPath $path) { throw 'Arquivo de pares já existe' }
  [IO.File]::WriteAllText($path, ($body | ConvertTo-Json -Depth 15 -Compress) + "`n", [Text.UTF8Encoding]::new($false))
}

foreach ($side in $sides.Values) { Confirm-Checkout $side }
$planFile = Join-Path $output "$prefix-plan.json"
if ($Action -eq 'Prepare') {
  foreach ($arm in 'A','B') {
    $side = $sides[$arm]
    Push-Location -LiteralPath $side.Tree
    try {
      . $context $side.Port
      Confirm-Targets
      $manifest = Join-Path $output "clock-$prefix-$arm-mother.private.json"
      $seedLog = Join-Path $output "clock-$prefix-$arm-seed.log"
      $temporary = Join-Path $side.Tree 'backend/tests/qa/task029-r4-paired-fixture-local.ts'
      if (Test-Path -LiteralPath $temporary) { throw 'Fixture temporária já existe' }
      Copy-Item -LiteralPath $fixture -Destination $temporary
      try {
        node --import tsx $temporary $side.Port $side.Cluster $manifest 5 $seedStart $season > $seedLog
        if ($LASTEXITCODE) { throw 'Criação de coorte falhou' }
      } finally {
        Remove-Item -LiteralPath $temporary
      }
      node $oracle capture $side.Port $manifest $seedStart (Join-Path $output "$prefix-$arm-before.json")
      if ($LASTEXITCODE) { throw 'Captura inicial de coorte falhou' }
    } finally {
      Pop-Location
    }
  }
  node $oracle compare (Join-Path $output "$prefix-A-before.json") (Join-Path $output "$prefix-B-before.json")
  if ($LASTEXITCODE) { throw 'Entradas dos pares divergem' }

  $groups = @(
    @{ Arm = 'A'; Pairs = @(1) }, @{ Arm = 'B'; Pairs = @(1,2) }, @{ Arm = 'A'; Pairs = @(2,3) },
    @{ Arm = 'B'; Pairs = @(3,4) }, @{ Arm = 'A'; Pairs = @(4,5) }, @{ Arm = 'B'; Pairs = @(5) }
  )
  $scenario = if ($Calendar -eq 'anual') { @(
    @{ kind = 'ordinary'; date = '2027-01-30'; maxMs = 1500 },
    @{ kind = 'finance'; date = '2027-01-31'; maxMs = 5000 },
    @{ kind = 'rollover'; date = '2027-02-01'; maxMs = 1500; reloadAfter = $true }
  ) } else { @(
    @{ kind = 'ordinary'; date = '2027-07-30'; maxMs = 1500 },
    @{ kind = 'finance'; date = '2027-07-31'; maxMs = 5000 },
    @{ kind = 'rollover'; date = '2027-08-01'; maxMs = 1500; reloadAfter = $true }
  ) }
  $order = @(for ($i = 0; $i -lt $groups.Count; $i++) {
    $group = $groups[$i]
    $mother = Get-Content -LiteralPath (Join-Path $output "clock-$prefix-$($group.Arm)-mother.private.json") -Raw | ConvertFrom-Json
    $label = "$prefix-$($i + 1)"
    $cases = @(for ($j = 0; $j -lt $group.Pairs.Count; $j++) {
      $pair = $group.Pairs[$j]
      $original = $mother.cases[$pair - 1]
      [ordered]@{ trial = $j + 1; projectionSeedIndex = $pair; login = $original.login; password = $original.password; saveId = $original.saveId }
    })
    Save-Json (Join-Path $output "clock-$label.private.json") @{
      catalogVersion = $mother.catalogVersion; start = $mother.start; cases = $cases; scenarios = $scenario
    }
    [ordered]@{ label = $label; arm = $group.Arm; pairs = $group.Pairs; sha = $sides[$group.Arm].Sha }
  })
  Save-Json $planFile @{ calendar = $Calendar; order = $order; seed = (('2a' * 32)); start = $seedStart }
  Write-Output "Cinco pares preparados e confirmados em $Calendar"
  return
}

$work = Get-Content -LiteralPath $planFile -Raw | ConvertFrom-Json
if ($work.calendar -ne $Calendar -or $work.order.Count -ne 6) { throw 'Plano alternado inválido' }
$preparedSha = if ($PreparedCandidateSha) { $PreparedCandidateSha } else { $CandidateSha }
foreach ($group in $work.order) {
  $expected = if ($group.arm -eq 'A') { $sides.A.Sha } else { $preparedSha }
  if ($group.arm -notin 'A','B' -or $group.sha -ne $expected) { throw 'SHA da preparação divergiu do plano' }
}
if ($Action -eq 'Audit') {
  $record = Get-Content -LiteralPath (Join-Path $output "$prefix-observed.json") -Raw | ConvertFrom-Json
  if ($record.measuredCandidateSha -ne $CandidateSha -or $record.observations.Count -ne 30) { throw 'Série medida incompleta ou com outro SHA' }
  $end = if ($Calendar -eq 'anual') { '2027-02-01' } else { '2027-08-01' }
  $audit = @()
  foreach ($method in 'capture','receipt-capture','opening-capture') {
    foreach ($arm in 'A','B') {
      $side = $sides[$arm]
      . $context $side.Port
      Confirm-Targets
      $mother = Join-Path $output "clock-$prefix-$arm-mother.private.json"
      node $oracle $method $side.Port $mother $end (Join-Path $output "$prefix-$arm-$method-after.json")
      if ($LASTEXITCODE) { throw 'Captura posterior dos pares falhou' }
    }
    $comparison = node $oracle compare (Join-Path $output "$prefix-A-$method-after.json") (Join-Path $output "$prefix-B-$method-after.json")
    if ($LASTEXITCODE) { throw 'Oráculo posterior dos pares financeiro divergiu' }
    $audit += [ordered]@{ method = $method; comparison = $comparison | ConvertFrom-Json }
  }
  Save-Json (Join-Path $output "$prefix-audit.json") @{ calendar = $Calendar; measuredCandidateSha = $CandidateSha; audit = $audit }
  Write-Output "Fatos, recibos e aberturas equivalentes após os cinco pares em $Calendar"
  return
}
foreach ($arm in 'A','B') {
  $side = $sides[$arm]
  . $context $side.Port
  Confirm-Targets
  $mother = Join-Path $output "clock-$prefix-$arm-mother.private.json"
  $snapshot = Join-Path $output "$prefix-$arm-before-confirmed-$($side.Sha.Substring(0,7)).json"
  node $oracle capture $side.Port $mother $seedStart $snapshot
  if ($LASTEXITCODE) { throw 'Revalidação das carreiras preparadas falhou' }
  node $oracle compare (Join-Path $output "$prefix-$arm-before.json") $snapshot
  if ($LASTEXITCODE) { throw 'Carreira preparada mudou antes da cronometragem' }
}
$overlap = $Calendar -eq 'cruzado-carga'
if ($overlap) {
  if (!$SourceManifest -or !(Test-Path -LiteralPath $SourceManifest)) { throw 'Fonte esportiva de QA ausente' }
  . $context 55458
  Confirm-Targets
  $env:FUTEBAS_QA_SOURCE_DATABASE_URL = $env:TEST_DATABASE_URL
  $env:FUTEBAS_TASK029_PROBE_MANIFEST = (Resolve-Path -LiteralPath $SourceManifest).Path
} else {
  Remove-Item -LiteralPath Env:FUTEBAS_TASK029_PROBE_MANIFEST -ErrorAction SilentlyContinue
}

$reservationOwned = $false
$temporaryConfigs = @()
$observed = @()
try {
  if ($ReservationMarker) {
    [IO.File]::Open($ReservationMarker,[IO.FileMode]::CreateNew).Dispose()
    $reservationOwned = $true
    Start-Sleep -Seconds 3
  }
  if ($CompiledProjection -and $overlap) {
    $config = Join-Path $PSScriptRoot '../../tsconfig.qa-match-clock.json'
    foreach ($side in $sides.Values) {
      $destination = Join-Path $side.Tree 'backend/tsconfig.qa-match-clock.json'
      if (!(Test-Path -LiteralPath $destination)) {
        Copy-Item -LiteralPath $config -Destination $destination
        $temporaryConfigs += $destination
      }
    }
  }
  foreach ($group in $work.order) {
    $side = $sides[$group.arm]
    . $context $side.Port
    Confirm-Targets
    $evidence = Join-Path $output "clock-$($group.label).private.json"
    & $runner -Tree $side.Tree -ExpectedSha $side.Sha -Port $side.Port -Manifest $evidence -OutputDirectory $output `
      -Label $group.label -FinancialOverlap:$overlap -CompiledProjection:($CompiledProjection -and $overlap)
    $browserFile = Join-Path $output "clock-$($group.label)-browser.json"
    $browser = Get-Content -LiteralPath $browserFile -Raw | ConvertFrom-Json
    if ($browser.samples.Count -ne $group.pairs.Count * 3) { throw 'Amostras de um grupo incompletas' }
    foreach ($sample in $browser.samples) {
      if ($sample.trial -lt 1 -or $sample.trial -gt $group.pairs.Count) { throw 'Trial fora do plano' }
      $pair = $group.pairs[$sample.trial - 1]
      if ($sample.projection -and $sample.projectionSeedIndex -ne $pair) { throw 'Semente da projeção divergiu do par' }
      $observed += [ordered]@{
        arm = $group.arm; pair = $pair; sha = $side.Sha; label = $group.label; trial = $sample.trial
        kind = $sample.kind; date = $sample.date; seed = $sample.projectionSeedIndex
        projectionStartedOnClick = $sample.startedProbeOnClick; launchMs = $sample.initializationMs
        centralMs = $sample.fullMs; combinedMs = $sample.combinedMs; http = $sample.status
      }
    }
  }
  Save-Json (Join-Path $output "$prefix-observed.json") @{
    calendar = $Calendar; preparedCandidateSha = $preparedSha; measuredCandidateSha = $CandidateSha; observations = $observed
  }
} finally {
  foreach ($temporary in $temporaryConfigs) { Remove-Item -LiteralPath $temporary }
  if ($reservationOwned) { Remove-Item -LiteralPath $ReservationMarker }
}
