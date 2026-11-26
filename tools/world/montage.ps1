# tools/world/montage.ps1 鈥?鎶婂嚑寮犳埅鍥炬嫾鎴愪竴寮犲皬鍥撅紙鐪嬪浘鐢紝涓嶈繘浜や粯锛夛細-Files a.jpg,b.jpg -Out x.jpg -W 480 -Cols 3
param([string]$FileList, [string]$Out, [int]$W = 480, [int]$Cols = 3, [int]$Q = 70)
Add-Type -AssemblyName System.Drawing
$Files = $FileList.Split(','); $imgs = $Files | % { [System.Drawing.Image]::FromFile($_) }
$h = [int]($W * $imgs[0].Height / $imgs[0].Width)
$rows = [math]::Ceiling($imgs.Count / $Cols)
$bmp = New-Object System.Drawing.Bitmap ($W * $Cols), ($h * $rows)
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = 'HighQualityBicubic'; $g.Clear([System.Drawing.Color]::Black)
$font = New-Object System.Drawing.Font 'Arial', 11
for ($i = 0; $i -lt $imgs.Count; $i++) { $x = ($i % $Cols) * $W; $y = [math]::Floor($i / $Cols) * $h; $g.DrawImage($imgs[$i], $x, $y, $W, $h); $g.DrawString([IO.Path]::GetFileNameWithoutExtension($Files[$i]), $font, [System.Drawing.Brushes]::Yellow, $x + 4, $y + 4) }
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | ? { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters 1; $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$Q)
$bmp.Save($Out, $enc, $ep); $g.Dispose(); $bmp.Dispose(); $imgs | % { $_.Dispose() }
[Convert]::ToBase64String([IO.File]::ReadAllBytes($Out)) | Set-Content ($Out + '.b64') -NoNewline
"{0} bytes, b64 {1}" -f (Get-Item $Out).Length, (Get-Item ($Out + '.b64')).Length

