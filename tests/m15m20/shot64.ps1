param([string]$list, [int]$w = 560, [int]$cols = 2, [int]$q = 70)
# tile several screenshots (comma separated paths) into one jpeg and print it as base64 (remote viewing)
Add-Type -AssemblyName System.Drawing
$files = $list.Split(',') | Where-Object { $_ -and (Test-Path $_) }
$imgs = @($files | ForEach-Object { [System.Drawing.Image]::FromFile($_) })
if ($imgs.Count -eq 0) { 'NOFILES'; exit }
$h = [int]($imgs[0].Height * $w / $imgs[0].Width)
$rows = [math]::Ceiling($imgs.Count / $cols)
$bmp = New-Object System.Drawing.Bitmap ($w * [math]::Min($cols, $imgs.Count)), ($h * $rows)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$font = New-Object System.Drawing.Font 'Arial', 11
for ($i = 0; $i -lt $imgs.Count; $i++) {
  $x = ($i % $cols) * $w; $y = [math]::Floor($i / $cols) * $h
  $g.DrawImage($imgs[$i], $x, $y, $w, $h)
  $g.FillRectangle([System.Drawing.Brushes]::Black, $x, $y, 40, 18)
  $g.DrawString("$($i + 1)", $font, [System.Drawing.Brushes]::Yellow, $x + 4, $y + 1)
}
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters 1
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$q)
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, $codec, $ep)
$g.Dispose(); $bmp.Dispose(); foreach ($im in $imgs) { $im.Dispose() }
$b64 = [Convert]::ToBase64String($ms.ToArray())
Set-Content -Path "$env:TEMP\b_shot.b64" -Value $b64 -NoNewline -Encoding ascii
"LEN $($b64.Length)"
