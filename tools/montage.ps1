# tools/montage.ps1 - stitch screenshots into a grid on the PC (so only one small image has to be transferred)
#   & .\tools\montage.ps1 -Out a.jpg -Cols 5 -W 260 -Files f1.jpg,f2.jpg -Labels a,b   (missing files become black tiles)
#   NOTE: keep this file ASCII / UTF-8 with BOM - PowerShell 5.1 reads BOM-less UTF-8 as GBK and can swallow the param() line
param([string]$Out, [int]$Cols = 5, [int]$W = 260, [string[]]$Files, [string[]]$Labels)
Add-Type -AssemblyName System.Drawing
$first = $Files | ? { $_ -and (Test-Path $_) } | Select -First 1
if (-not $first) { "montage: no input files exist"; return }
$im0 = [Drawing.Image]::FromFile($first); $H = [int]($im0.Height * $W / $im0.Width); $im0.Dispose()
$rows = [Math]::Ceiling($Files.Count / $Cols); $lh = 16
$bmp = New-Object Drawing.Bitmap ($Cols * $W), ($rows * ($H + $lh)); $gr = [Drawing.Graphics]::FromImage($bmp)
$gr.Clear([Drawing.Color]::FromArgb(20, 20, 20)); $gr.InterpolationMode = 'HighQualityBicubic'
$font = New-Object Drawing.Font 'Arial', 9; $br = [Drawing.Brushes]::Yellow
for ($i = 0; $i -lt $Files.Count; $i++) {
  $x = ($i % $Cols) * $W; $y = [Math]::Floor($i / $Cols) * ($H + $lh)
  $lab = if ($Labels -and $i -lt $Labels.Count) { $Labels[$i] } else { [IO.Path]::GetFileNameWithoutExtension($Files[$i]) }
  $gr.DrawString($lab, $font, $br, $x + 3, $y + 1)
  if (Test-Path $Files[$i]) { $im = [Drawing.Image]::FromFile($Files[$i]); $gr.DrawImage($im, $x, $y + $lh, $W, $H); $im.Dispose() }
}
$enc = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | ? MimeType -eq 'image/jpeg'
$ep = New-Object Drawing.Imaging.EncoderParameters 1; $ep.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), 82L
$bmp.Save($Out, $enc, $ep); $gr.Dispose(); $bmp.Dispose()
"montage $Out  $($Cols * $W)x$($rows * ($H + $lh))  $([int]((Get-Item $Out).Length / 1KB)) KB"
