$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$path = Join-Path (Get-Location) 'apps/web/public/assets/clubs/corinthians-2026.png'
$sourceCopy = Join-Path (Get-Location) 'artifacts/t01/source-originals/corinthians-2026.png'
New-Item -ItemType Directory -Force -Path (Split-Path $sourceCopy) | Out-Null
Copy-Item -LiteralPath $path -Destination $sourceCopy -Force
$bitmap = [System.Drawing.Bitmap]::new($path)
$minX = $bitmap.Width; $minY = $bitmap.Height; $maxX = -1; $maxY = -1
for ($y = 0; $y -lt $bitmap.Height; $y += 2) {
  for ($x = 0; $x -lt $bitmap.Width; $x += 2) {
    if ($bitmap.GetPixel($x, $y).A -gt 5) {
      if ($x -lt $minX) { $minX = $x }; if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }; if ($y -gt $maxY) { $maxY = $y }
    }
  }
}
$padding = 12
$left = [Math]::Max(0, $minX - $padding); $top = [Math]::Max(0, $minY - $padding)
$right = [Math]::Min($bitmap.Width - 1, $maxX + $padding); $bottom = [Math]::Min($bitmap.Height - 1, $maxY + $padding)
$rect = [System.Drawing.Rectangle]::new($left, $top, $right - $left + 1, $bottom - $top + 1)
$trimmed = $bitmap.Clone($rect, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$temporary = "$path.normalized.png"
$trimmed.Save($temporary, [System.Drawing.Imaging.ImageFormat]::Png)
$bitmap.Dispose(); $trimmed.Dispose()
Move-Item -LiteralPath $temporary -Destination $path -Force
Write-Output "Original $($rect.Width)x$($rect.Height) crop at ($left,$top); normalized transparent canvas written."
