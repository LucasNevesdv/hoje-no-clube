$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$assetsDir = Join-Path (Get-Location) 'apps/web/public/assets/players/palmeiras'
New-Item -ItemType Directory -Force -Path $assetsDir | Out-Null
$players = @(
  @{ id='palmeiras-bruno-bertinato'; name='Bruno Bertinato'; file='bruno-bertinato.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2026/08/Bruno-Bertinato-2.png' },
  @{ id='palmeiras-carlos-miguel'; name='Carlos Miguel'; file='carlos-miguel.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/08/Carlos-Miguel-4.png' },
  @{ id='palmeiras-marcelo-lomba'; name='Marcelo Lomba'; file='marcelo-lomba.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2021/12/Lomba-5.png' },
  @{ id='palmeiras-alexander-barboza'; name='Alexander Barboza'; file='alexander-barboza.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2026/07/Barboza-ABA-JOGADORES.png' },
  @{ id='palmeiras-benedetti'; name='Benedetti'; file='benedetti.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/03/Benedetti-5.png' },
  @{ id='palmeiras-bruno-fuchs'; name='Bruno Fuchs'; file='bruno-fuchs.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/02/Bruno-Fuchs-5.png' },
  @{ id='palmeiras-gustavo-gomez'; name='Gustavo Gómez'; file='gustavo-gomez.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2019/05/Gustavo-Gome%CC%81z.png' },
  @{ id='palmeiras-murilo'; name='Murilo'; file='murilo.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2022/01/Murilo-5.png' },
  @{ id='palmeiras-agustin-giay'; name='Agustín Giay'; file='agustin-giay.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2024/06/Giay-3.png' },
  @{ id='palmeiras-khellven'; name='Khellven'; file='khellven.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/08/Khellven-4.png' },
  @{ id='palmeiras-arthur'; name='Arthur'; file='arthur.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2026/02/Arthur-1.png' },
  @{ id='palmeiras-jefte'; name='Jefté'; file='jefte.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/08/Jefte%CC%81.png' },
  @{ id='palmeiras-joaquin-piquerez'; name='Joaquín Piquerez'; file='joaquin-piquerez.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2021/08/Piquerez-4.png' },
  @{ id='palmeiras-andreas-pereira'; name='Andreas Pereira'; file='andreas-pereira.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/09/Andreas-3.png' },
  @{ id='palmeiras-emiliano-martinez'; name='Emiliano Martínez'; file='emiliano-martinez.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/01/Emiliano-Marti%CC%81nez.png' },
  @{ id='palmeiras-felipe-anderson'; name='Felipe Anderson'; file='felipe-anderson.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2024/07/F.Anderson-1.png' },
  @{ id='palmeiras-larson'; name='Larson'; file='larson.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2026/01/Larsson-1.png' },
  @{ id='palmeiras-lucas-evangelista'; name='Lucas Evangelista'; file='lucas-evangelista.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/03/Evangelista-1.png' },
  @{ id='palmeiras-marlon-freitas'; name='Marlon Freitas'; file='marlon-freitas.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2026/01/Marlon-3.png' },
  @{ id='palmeiras-mauricio'; name='Mauricio'; file='mauricio.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2024/06/Mauricio-6.png' },
  @{ id='palmeiras-jhon-arias'; name='Jhon Arias'; file='jhon-arias.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2026/02/Arias.png' },
  @{ id='palmeiras-lopez'; name='López'; file='lopez.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2022/06/Flaco-3.png' },
  @{ id='palmeiras-paulinho'; name='Paulinho'; file='paulinho.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/01/Paulinho-5.png' },
  @{ id='palmeiras-ramon-sosa'; name='Ramón Sosa'; file='ramon-sosa.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/07/Sosa-3.png' },
  @{ id='palmeiras-vitor-roque'; name='Vitor Roque'; file='vitor-roque.png'; url='https://www.palmeiras.com.br/wp-content/uploads/2025/03/Vitor-Roque-5.png' }
)

$manifest = @()
foreach ($player in $players) {
  $sourcePath = Join-Path $env:TEMP "futebas-$($player.id)-source.png"
  Invoke-WebRequest -Uri $player.url -UseBasicParsing -OutFile $sourcePath
  $source = [System.Drawing.Bitmap]::new($sourcePath)
  $minX = $source.Width; $minY = $source.Height; $maxX = -1; $maxY = -1
  for ($y = 0; $y -lt $source.Height; $y += 2) {
    for ($x = 0; $x -lt $source.Width; $x += 2) {
      if ($source.GetPixel($x, $y).A -gt 12) {
        if ($x -lt $minX) { $minX = $x }
        if ($x -gt $maxX) { $maxX = $x }
        if ($y -lt $minY) { $minY = $y }
        if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }
  if ($maxX -lt $minX -or $maxY -lt $minY) { throw "No visible pixels for $($player.name)" }
  $boxHeight = $maxY - $minY + 1
  $cropHeight = [Math]::Min($source.Height - $minY, [int][Math]::Round($boxHeight * 0.34))
  $cropWidth = [int][Math]::Round($cropHeight * 0.8)
  $centerX = ($minX + $maxX) / 2
  $cropX = [int][Math]::Round($centerX - ($cropWidth / 2))
  $cropX = [Math]::Max(0, [Math]::Min($source.Width - $cropWidth, $cropX))
  $crop = [System.Drawing.Rectangle]::new($cropX, $minY, $cropWidth, $cropHeight)
  $portrait = $source.Clone($crop, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $target = [System.Drawing.Bitmap]::new(320, 400, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($target)
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.DrawImage($portrait, 0, 0, 320, 400)
  $outPath = Join-Path $assetsDir $player.file
  $target.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $manifest += [pscustomobject]@{ id=$player.id; name=$player.name; path="/assets/players/palmeiras/$($player.file)"; source=$player.url; status='official-roster-photo-cropped' }
  $graphics.Dispose(); $target.Dispose(); $portrait.Dispose(); $source.Dispose()
  Remove-Item -LiteralPath $sourcePath
  Write-Output "OK $($player.name) $cropWidth x $cropHeight"
}

$manifest | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8 (Join-Path (Get-Location) 'apps/web/src/data/palmeiras-portraits.json')
