$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$TILE = 4.0
$COLS = 168; $ROWS = 96

$img = [System.Drawing.Bitmap]::new('C:\Users\pc\gta-web\godot\assets\world\hawkins_world.png')
$pw = $img.Width; $ph = $img.Height
$water = New-Object 'bool[]' 16128
for ($r = 0; $r -lt $ROWS; $r++) {
    for ($c = 0; $c -lt $COLS; $c++) {
        $u = [int]((($c + 0.5) / $COLS) * $pw)
        $v = [int]((($r + 0.5) / $ROWS) * $ph)
        if ($u -ge $pw) { $u = $pw - 1 }
        if ($v -ge $ph) { $v = $ph - 1 }
        $px = $img.GetPixel($u, $v)
        $rr = [int]$px.R; $gg = [int]$px.G; $bb = [int]$px.B
        $isW = ($bb -gt 70) -and (($bb - $gg) -gt 18) -and (($bb - $rr) -gt 45)
        if ($isW) { $water[$r * $COLS + $c] = $true }
    }
}
$img.Dispose()
$cnt = 0
for ($i = 0; $i -lt 16128; $i++) { if ($water[$i]) { $cnt++ } }
Write-Output "water cells from art: $cnt of 16128"

function Test-WaterBox([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $n = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        if ($water[$y * 168 + $x]) { $n++ } } }
    return $n
}

$lots = @(
    @{ tag = 'MAIN-A';    x = 172; y = 128; w = 16; d = 9 },
    @{ tag = 'MAIN-B';    x = 416; y = 264; w = 16; d = 9 },
    @{ tag = 'MAIN-C';    x = 236; y = 304; w = 16; d = 9 },
    @{ tag = 'DINER-A';   x = 200; y = 356; w = 14; d = 11 },
    @{ tag = 'DINER-B';   x = 232; y = 304; w = 14; d = 11 },
    @{ tag = 'GROCERY-A'; x = 272; y = 16;  w = 14; d = 18 },
    @{ tag = 'GROCERY-B'; x = 268; y = 316; w = 14; d = 18 },
    @{ tag = 'ARCADE-A';  x = 308; y = 188; w = 6;  d = 12 },
    @{ tag = 'ARCADE-B';  x = 276; y = 48;  w = 12; d = 6 },
    @{ tag = 'ARCADE-C';  x = 344; y = 36;  w = 12; d = 6 },
    @{ tag = 'ARCADE-D';  x = 424; y = 88;  w = 6;  d = 12 },
    @{ tag = 'POLICE-A';  x = 232; y = 304; w = 14; d = 12 },
    @{ tag = 'POLICE-B';  x = 196; y = 312; w = 14; d = 12 },
    @{ tag = 'POLICE-C';  x = 416; y = 264; w = 14; d = 12 },
    @{ tag = 'POLICE-D';  x = 132; y = 224; w = 14; d = 12 }
)
foreach ($L in $lots) {
    $tx = [int]($L.x / 4); $ty = [int]($L.y / 4)
    $tw = [int][Math]::Ceiling($L.w / 4); $td = [int][Math]::Ceiling($L.d / 4)
    $wn = Test-WaterBox $tx $ty $tw $td
    $verdict = 'DRY'
    if ($wn -gt 0) { $verdict = "WATER($wn)" }
    Write-Output ("$($L.tag.PadRight(11)) ($($L.x),$($L.y)) $($L.w)x$($L.d) tiles=$tw x $td => $verdict")
}