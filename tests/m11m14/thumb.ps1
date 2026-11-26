param([string[]]$Paths, [int]$W = 640, [int]$Q = 72)
# Downscale screenshots to JPEG and print base64 (for remote viewing)
Add-Type -AssemblyName System.Drawing
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters 1
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$Q)
foreach ($p in $Paths) {
  if (-not (Test-Path $p)) { Write-Output "##IMG $p MISSING"; continue }
  $img = [System.Drawing.Image]::FromFile($p)
  $h = [int]($img.Height * $W / $img.Width)
  $bmp = New-Object System.Drawing.Bitmap $W, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($img, 0, 0, $W, $h); $g.Dispose()
  $ms = New-Object System.IO.MemoryStream; $bmp.Save($ms, $codec, $ep); $img.Dispose(); $bmp.Dispose()
  Write-Output ("##IMG " + [System.IO.Path]::GetFileName($p) + " " + [Convert]::ToBase64String($ms.ToArray()))
}
