param(
    [double]$X0 = 260, [double]$Y0 = 0, [double]$X1 = 460, [double]$Y1 = 260,
    [string]$Out = 'C:\Users\pc\gta-web\godot\shots\lots_marked.png',
    [string]$Set = 'zoom'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

if ($Set -eq 'zoom') {
    $cands = @(
        @{ n = 'main 9x16@272,20 y270';    x = 272; y = 20;  w = 9;  d = 16; c = [System.Drawing.Color]::Red },
        @{ n = 'main 16x9@300,188 y0';     x = 300; y = 188; w = 16; d = 9;  c = [System.Drawing.Color]::Orange },
        @{ n = 'main 16x9@328,212 y180';   x = 328; y = 212; w = 16; d = 9;  c = [System.Drawing.Color]::Yellow },
        @{ n = 'main 16x9@328,196 y0';     x = 328; y = 196; w = 16; d = 9;  c = [System.Drawing.Color]::Lime },
        @{ n = 'arcade 12x6@304,188 y0';   x = 304; y = 188; w = 12; d = 6;  c = [System.Drawing.Color]::Cyan },
        @{ n = 'arcade 12x6@276,48 y180';  x = 276; y = 48;  w = 12; d = 6;  c = [System.Drawing.Color]::Gold },
        @{ n = 'arcade 6x12@328,192 y90';  x = 328; y = 192; w = 6;  d = 12; c = [System.Drawing.Color]::HotPink },
        @{ n = 'arcade 12x6@304,204 y0';   x = 304; y = 204; w = 12; d = 6;  c = [System.Drawing.Color]::SpringGreen },
        @{ n = 'diner 14x11@468,96 y180';  x = 468; y = 96;  w = 14; d = 11; c = [System.Drawing.Color]::Magenta },
        @{ n = 'grocery 18x14@328,212';    x = 328; y = 208; w = 18; d = 14; c = [System.Drawing.Color]::Blue }
    )
} else {
    $cands = @(
        @{ n = 'police 14x12@172,128 y0';  x = 172; y = 128; w = 14; d = 12; c = [System.Drawing.Color]::White },
        @{ n = 'grocery 18x14@416,260';    x = 416; y = 260; w = 18; d = 14; c = [System.Drawing.Color]::Blue },
        @{ n = 'grocery 18x14@160,352';    x = 160; y = 352; w = 18; d = 14; c = [System.Drawing.Color]::Cyan },
        @{ n = 'police 12x14@268,300';     x = 268; y = 300; w = 12; d = 14; c = [System.Drawing.Color]::Violet },
        @{ n = 'corner 16x9@200,356';      x = 200; y = 356; w = 16; d = 9;  c = [System.Drawing.Color]::Red }
    )
}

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
    $pen = New-Object System.Drawing.Pen $c.c, 5
    $g.DrawRectangle($pen, $lx, $ly, $lw, $lh)
    $pen.Dispose()
}
$font = New-Object System.Drawing.Font 'Consolas', 19, ([System.Drawing.FontStyle]::Bold)
$tags = 'ABCDEFGHIJKLMNO'
for ($i = 0; $i -lt $cands.Count; $i++) {
    $c = $cands[$i]
    $lx = [int](($c.x - $X0) * 8); $ly = [int](($c.y - $Y0) * 8)
    if ($lx -lt 0 -or $ly -lt 0 -or $lx -gt $pw -or $ly -gt $ph) { continue }
    $g.DrawString([string]$tags[$i], $font, [System.Drawing.Brushes]::Black, ($lx + 4), ($ly + 4))
    $g.DrawString([string]$tags[$i], $font, [System.Drawing.Brushes]::White, ($lx + 2), ($ly + 2))
}
$font.Dispose()
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
$src.Dispose()

for ($i = 0; $i -lt $cands.Count; $i++) {
    $c = $cands[$i]
    Write-Output ("{0}: {1}  origin=({2},{3}) {4}x{5} colour={6}" -f $tags[$i], $c.n, $c.x, $c.y, $c.w, $c.d, $c.c.Name)
}
Write-Output ("saved " + $Out)