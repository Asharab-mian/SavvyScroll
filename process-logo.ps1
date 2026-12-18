$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$src = 'C:\Users\Asharab\Downloads\SavvyScroll.png'
$outDir = 'c:\Users\Asharab\OneDrive\Pictures\Desktop\Scripts\peer-powered-learning-grove\public'

$bmp = [System.Drawing.Bitmap]::FromFile($src)
$w = $bmp.Width; $h = $bmp.Height
$rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
$data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$bytes = New-Object byte[] ($data.Stride * $h)
[System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
$bmp.UnlockBits($data)

# Background colour (transparent pixels / cream backdrop): sample top-left
$bgB = $bytes[2]; $bgG = $bytes[1]; $bgR = $bytes[0]
Write-Host "Image ${w}x${h}, bg RGB($bgR,$bgG,$bgB)"

$minX = $w; $maxX = 0; $minY = $h; $maxY = 0
for ($y = 0; $y -lt $h; $y++) {
  $row = $y * $data.Stride
  for ($x = 0; $x -lt $w; $x++) {
    $i = $row + ($x * 4)
    $dr = [int]$bytes[$i + 2] - [int]$bgR
    $dg = [int]$bytes[$i + 1] - [int]$bgG
    $db = [int]$bytes[$i] - [int]$bgB
    $dist2 = ($dr * $dr) + ($dg * $dg) + ($db * $db)
    if ($dist2 -gt 900) {
      if ($x -lt $minX) { $minX = $x }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
}
Write-Host "Content bbox: x $minX..$maxX, y $minY..$maxY"

$pad = 6
$cx = [Math]::Max(0, $minX - $pad); $cy = [Math]::Max(0, $minY - $pad)
$cw = [Math]::Min($w - $cx, ($maxX - $minX) + 1 + ($pad * 2))
$ch = [Math]::Min($h - $cy, ($maxY - $minY) + 1 + ($pad * 2))
$cropRect = New-Object System.Drawing.Rectangle($cx, $cy, $cw, $ch)
$cropped = $bmp.Clone($cropRect, $bmp.PixelFormat)
Write-Host "Cropped: $($cropped.Width)x$($cropped.Height)"

function Save-Canvas($path, $canvasW, $canvasH, $fitRatio) {
  $canvas = New-Object System.Drawing.Bitmap($canvasW, $canvasH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($canvas)
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $scale = [Math]::Min(($canvasW * $fitRatio) / $cropped.Width, ($canvasH * $fitRatio) / $cropped.Height)
  $dw = [int]($cropped.Width * $scale); $dh = [int]($cropped.Height * $scale)
  $dx = [int](($canvasW - $dw) / 2); $dy = [int](($canvasH - $dh) / 2)
  $dest = New-Object System.Drawing.Rectangle($dx, $dy, $dw, $dh)
  $g.DrawImage($cropped, $dest)
  $g.Dispose()
  $canvas.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $canvas.Dispose()
  Write-Host "Saved $path ($canvasW x $canvasH)"
}

# 1) Wide / tight crop - only the car visible, transparent background
$cropped.Save((Join-Path $outDir 'logo-car.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$widePath = Join-Path $outDir 'logo-car.png'
Write-Host "Saved $widePath ($cw x $ch)"

# 2) Square icon - car centred, for favicon / small placements
Save-Canvas (Join-Path $outDir 'logo-icon.png') 600 600 0.90

# 3) Banner - 3:1 wide canvas, car centred, for login hero
Save-Canvas (Join-Path $outDir 'logo-banner.png') 900 300 0.92

$cropped.Dispose(); $bmp.Dispose()
