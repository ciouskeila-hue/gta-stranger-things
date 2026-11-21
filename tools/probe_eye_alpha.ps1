Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Bitmap]::FromFile("C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\materials\brownlight_eye.png")
Write-Output "Image size: $($img.Width) x $($img.Height)"
$solidCount = 0
for ($y = 0; $y -lt $img.Height; $y += 32) {
    $row = ""
    for ($x = 0; $x -lt $img.Width; $x += 32) {
        $c = $img.GetPixel($x, $y)
        if ($c.A -gt 200) { $row += "#"; $solidCount++ } else { $row += "." }
    }
    Write-Output $row
}
Write-Output "Solid samples: $solidCount"
$img.Dispose()