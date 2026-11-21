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
        $k = [string]$r.c
        $cur = $streetKind[$ix]
        $better = $false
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

function Kind([int]$x, [int]$y) {
    if ($x -lt 0 -or $x -ge 168 -or $y -lt 0 -or $y -ge 96) { return 'oob' }
    $k = $streetKind[$y * 168 + $x]
    if ($k -eq '-') { return '.' }
    return $k.Substring(0, 1)
}

# Occupancy exactly as the lot search measured it: ceil(d/4) tiles deep.
$lots = @(
    @{ tag = 'MAIN';    x = 416; y = 264; w = 16; d = 9;  yaw = 0 },
    @{ tag = 'DINER';   x = 200; y = 356; w = 14; d = 11; yaw = 0 },
    @{ tag = 'GROCERY'; x = 272; y = 16;  w = 14; d = 18; yaw = 270 },
    @{ tag = 'ARCADE';  x = 308; y = 188; w = 6;  d = 12; yaw = 90 },
    @{ tag = 'POLICE';  x = 172; y = 128; w = 14; d = 12; yaw = 0 }
)

foreach ($L in $lots) {
    $tx = [int]($L.x / 4); $ty = [int]($L.y / 4)
    $tw = [int][Math]::Ceiling($L.w / 4); $td = [int][Math]::Ceiling($L.d / 4)
    $badB = 0; $badS = 0; $badW = 0; $fc = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($street[$ix]) { $badS++ }
        elseif ($water[$ix]) { $badW++ }
        elseif ($hard[$ix]) { $badB++ }
        elseif ($forest[$ix]) { $fc++ }
    } }
    $side = 'S'
    if ($L.yaw -eq 180) { $side = 'N' } elseif ($L.yaw -eq 90) { $side = 'E' } elseif ($L.yaw -eq 270) { $side = 'W' }
    $fHits = 0; $fTot = 0; $kinds = ''
    if ($side -eq 'S') { $ly = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $fTot++; if ($street[$ly * 168 + $x]) { $fHits++ }; $kinds = $kinds + (Kind $x $ly) } }
    if ($side -eq 'N') { $ly = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $fTot++; if ($street[$ly * 168 + $x]) { $fHits++ }; $kinds = $kinds + (Kind $x $ly) } }
    if ($side -eq 'E') { $lx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $fTot++; if ($street[$y * 168 + $lx]) { $fHits++ }; $kinds = $kinds + (Kind $lx $y) } }
    if ($side -eq 'W') { $lx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $fTot++; if ($street[$y * 168 + $lx]) { $fHits++ }; $kinds = $kinds + (Kind $lx $y) } }

    $other = ''
    foreach ($s in @('N', 'S', 'E', 'W')) { if ($s -eq $side) { continue }; $c = 0; $t = 0
        if ($s -eq 'S') { $ly = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t++; if ($street[$ly * 168 + $x]) { $c++ } } }
        if ($s -eq 'N') { $ly = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t++; if ($street[$ly * 168 + $x]) { $c++ } } }
        if ($s -eq 'E') { $lx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t++; if ($street[$y * 168 + $lx]) { $c++ } } }
        if ($s -eq 'W') { $lx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t++; if ($street[$y * 168 + $lx]) { $c++ } } }
        if ($c -gt 0) { $other = $other + "$s$c/$t " }
    }
    if ($other -eq '') { $other = 'none' }

    $verdict = 'FREE'
    if ($badB -gt 0 -or $badS -gt 0 -or $badW -gt 0) { $verdict = 'BLOCKED' }
    Write-Output ("[$($L.tag)] origin=($($L.x),$($L.y)) size=$($L.w)x$($L.d) yaw=$($L.yaw) front=$($side)")
    Write-Output ("     tiles=$tw x $td  buildingTiles=$badB streetTiles=$badS waterTiles=$badW forestTiles=$fc  => $verdict")
    Write-Output ("     storefront side adjacent kinds: $kinds  (street=$fHits/$fTot)  other street sides: $other")
}