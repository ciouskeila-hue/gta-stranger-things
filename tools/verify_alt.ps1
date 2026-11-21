$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$hard   = New-Object 'bool[]' 16128
$street = New-Object 'bool[]' 16128
$water  = New-Object 'bool[]' 16128
$forest = New-Object 'bool[]' 16128
$streetKind = New-Object 'string[]' 16128
for ($i = 0; $i -lt 16128; $i++) { $streetKind[$i] = '-' }
foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) {
        $ix = $cy * 168 + $cx
        $hard[$ix] = $true; $street[$ix] = $true
        $k = [string]$r.c; $cur = $streetKind[$ix]; $better = $false
        if ($k -eq 'road') { $better = $true }
        elseif ($k -eq 'roadmark' -and $cur -ne 'road') { $better = $true }
        elseif ($k -eq 'pave' -and $cur -eq '-') { $better = $true }
        if ($better) { $streetKind[$ix] = $k }
    }
}
foreach ($b in $town.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $hard[$y * 168 + $x] = $true } } }
}
foreach ($f in $world.forest) {
    $cx = [int][Math]::Floor([double]$f.x); $cy = [int][Math]::Floor([double]$f.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $forest[$cy * 168 + $cx] = $true }
}
foreach ($c in $world.water) {
    $cx = [int][Math]::Floor([double]$c.x); $cy = [int][Math]::Floor([double]$c.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $water[$cy * 168 + $cx] = $true }
}

$lots = @(
    @{ tag = 'MAIN-A';    x = 172; y = 128; w = 16; d = 9;  yaw = 0 },
    @{ tag = 'MAIN-B';    x = 416; y = 264; w = 16; d = 9;  yaw = 0 },
    @{ tag = 'MAIN-C';    x = 236; y = 304; w = 16; d = 9;  yaw = 180 },
    @{ tag = 'DINER-A';   x = 200; y = 356; w = 14; d = 11; yaw = 0 },
    @{ tag = 'DINER-B';   x = 232; y = 304; w = 14; d = 11; yaw = 180 },
    @{ tag = 'DINER-C';   x = 204; y = 352; w = 11; d = 14; yaw = 90 },
    @{ tag = 'GROCERY-A'; x = 272; y = 16;  w = 14; d = 18; yaw = 270 },
    @{ tag = 'GROCERY-B'; x = 268; y = 316; w = 14; d = 18; yaw = 270 },
    @{ tag = 'ARCADE-A';  x = 308; y = 188; w = 6;  d = 12; yaw = 90 },
    @{ tag = 'ARCADE-B';  x = 276; y = 48;  w = 12; d = 6;  yaw = 0 },
    @{ tag = 'ARCADE-C';  x = 344; y = 36;  w = 12; d = 6;  yaw = 0 },
    @{ tag = 'ARCADE-D';  x = 424; y = 88;  w = 6;  d = 12; yaw = 90 },
    @{ tag = 'POLICE-A';  x = 232; y = 304; w = 14; d = 12; yaw = 180 },
    @{ tag = 'POLICE-B';  x = 196; y = 312; w = 14; d = 12; yaw = 180 },
    @{ tag = 'POLICE-C';  x = 416; y = 264; w = 14; d = 12; yaw = 0 },
    @{ tag = 'POLICE-D';  x = 132; y = 224; w = 14; d = 12; yaw = 0 }
)

foreach ($L in $lots) {
    $tx = [int]($L.x / 4); $ty = [int]($L.y / 4)
    $tw = [int][Math]::Ceiling($L.w / 4); $td = [int][Math]::Ceiling($L.d / 4)
    $badB = 0; $badS = 0; $badW = 0; $fc = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($street[$ix]) { $badS++ } elseif ($water[$ix]) { $badW++ }
        elseif ($hard[$ix]) { $badB++ } elseif ($forest[$ix]) { $fc++ }
    } }
    $side = 'S'
    if ($L.yaw -eq 180) { $side = 'N' } elseif ($L.yaw -eq 90) { $side = 'E' } elseif ($L.yaw -eq 270) { $side = 'W' }
    $fTot = 0; $fHits = 0; $kinds = ''
    if ($side -eq 'S') { $ly = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $fTot++; if ($street[$ly * 168 + $x]) { $fHits++ }; $k = $streetKind[$ly * 168 + $x]; if ($k -eq '-') { $kinds = $kinds + '.' } else { $kinds = $kinds + $k.Substring(0, 1) } } }
    if ($side -eq 'N') { $ly = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $fTot++; if ($street[$ly * 168 + $x]) { $fHits++ }; $k = $streetKind[$ly * 168 + $x]; if ($k -eq '-') { $kinds = $kinds + '.' } else { $kinds = $kinds + $k.Substring(0, 1) } } }
    if ($side -eq 'E') { $lx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $fTot++; if ($street[$y * 168 + $lx]) { $fHits++ }; $k = $streetKind[$y * 168 + $lx]; if ($k -eq '-') { $kinds = $kinds + '.' } else { $kinds = $kinds + $k.Substring(0, 1) } } }
    if ($side -eq 'W') { $lx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $fTot++; if ($street[$y * 168 + $lx]) { $fHits++ }; $k = $streetKind[$y * 168 + $lx]; if ($k -eq '-') { $kinds = $kinds + '.' } else { $kinds = $kinds + $k.Substring(0, 1) } } }
    $other = ''
    foreach ($s in @('N', 'S', 'E', 'W')) {
        if ($s -eq $side) { continue }
        $c = 0; $t = 0
        if ($s -eq 'S') { $ly = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t++; if ($street[$ly * 168 + $x]) { $c++ } } }
        if ($s -eq 'N') { $ly = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t++; if ($street[$ly * 168 + $x]) { $c++ } } }
        if ($s -eq 'E') { $lx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t++; if ($street[$y * 168 + $lx]) { $c++ } } }
        if ($s -eq 'W') { $lx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t++; if ($street[$y * 168 + $lx]) { $c++ } } }
        if ($c -gt 0) { $other = $other + "$s$c/$t " }
    }
    if ($other -eq '') { $other = '-' }
    $dx = $L.x + $L.w * 0.5 - 330.0; $dy = $L.y + $L.d * 0.5 - 115.0
    $dist = [Math]::Round([Math]::Sqrt($dx * $dx + $dy * $dy))
    $verdict = 'FREE'
    if ($badB -gt 0 -or $badS -gt 0 -or $badW -gt 0) { $verdict = 'BLOCKED' }
    Write-Output ("$($L.tag.PadRight(11)) ($($L.x),$($L.y)) $($L.w)x$($L.d) yaw=$($L.yaw) front=$side | $verdict bld=$badB st=$badS wat=$badW for=$fc | frontage $fHits/$fTot [$kinds] | other: $other | dist=$dist")
}