param(
    [double]$X0 = 140, [double]$Y0 = 0, [double]$X1 = 520, [double]$Y1 = 384,
    [string]$Out = 'C:\Users\pc\gta-web\godot\shots\final_lots.png'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$cands = @(
    @{ n = '1 main_street 16x9 y90 @300,188'; x = 300; y = 188; w = 9;  d = 16; c = [System.Drawing.Color]::Red },
    @{ n = '2 grocery 18x14 y270 @272,16';    x = 272; y = 16;  w = 14; d = 18; c = [System.Drawing.Color]::Lime },
    @{ n = '3 diner 14x11 y0 @200,356';       x = 200; y = 356; w = 14; d = 11; c = [System.Drawing.Color]::Orange },
    @{ n = '4 arcade 12x6 y0 @276,48';        x = 276; y = 48;  w = 12; d = 6;  c = [System.Drawing.Color]::Cyan },
    @{ n = '5 police 14x12 y0 @172,128';      x = 172; y = 128; w = 14; d = 12; c = [System.Drawing.Color]::Magenta },
    @{ n = '5b police 14x12 y180 @468,96';    x = 468; y = 96;  w = 14; d = 12; c = [System.Drawing.Color]::White }
)

$src = [System.Drawing.Image]::FromFile('C:\Users\pc\gta-web\godot\assets\world\hawkins_world.png')
$px0 = [int]($X0 * 8); $py0 = [int]($Y0 * 8)
$pw = [int](($X1 - $X0) * 8); $ph = [int](($Y1 - $Y0) * 8)
$rect = New-Object System.Drawing.Rectangle $px0, $py0, $pw, $ph
$bmp = New-Object System.Drawing.Bitmap $pw, $ph
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $pw, $ph), $rect, [System.Drawing.GraphicsUnit]::Pixel)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::None

foreach ($c in $cands) {
    $lx = [int](($c.x - $X0) * 8); $ly = [int](($c.y - $Y0) * 8)
    $lw = [int]($c.w * 8); $lh = [int]($c.d * 8)
    if ($lx + $lw -lt 0 -or $ly + $lh -lt 0 -or $lx -gt $pw -or $ly -gt $ph) { continue }
    $pen = New-Object System.Drawing.Pen $c.c, 6
    $g.DrawRectangle($pen, $lx, $ly, $lw, $lh)
    $pen.Dispose()
}
$font = New-Object System.Drawing.Font 'Consolas', 22, ([System.Drawing.FontStyle]::Bold)
for ($i = 0; $i -lt $cands.Count; $i++) {
    $c = $cands[$i]
    $lx = [int](($c.x - $X0) * 8); $ly = [int](($c.y - $Y0) * 8)
    if ($lx -lt -20 -or $ly -lt -20 -or $lx -gt $pw -or $ly -gt $ph) { continue }
    $tag = [string]($i + 1)
    $g.DrawString($tag, $font, [System.Drawing.Brushes]::Black, ($lx + 4), ($ly + 4))
    $g.DrawString($tag, $font, [System.Drawing.Brushes]::White, ($lx + 2), ($ly + 2))
}
$font.Dispose(); $g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose(); $src.Dispose()
foreach ($c in $cands) { Write-Output ("{0}  origin=({1},{2}) {3}x{4}" -f $c.n, $c.x, $c.y, $c.w, $c.d) }
Write-Output ("saved " + $Out)