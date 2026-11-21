$ErrorActionPreference = 'Stop'
$COLS = 168; $ROWS = 96; $TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$blocked = New-Object 'bool[]' $(168 * 96)   # building or water: cannot build on
$road    = New-Object 'bool[]' $(168 * 96)
$roadkind = New-Object 'string[]' $(168 * 96)

foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt $COLS -and $cy -ge 0 -and $cy -lt $ROWS) {
        $ix = $cy*$COLS+$cx
        $road[$ix] = $true
        $c = [string]$r.c
        if ($roadkind[$ix] -eq '' -or $c -eq 'road') { $roadkind[$ix] = $c }
    }
}
foreach ($b in $world.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y=$y0; $y -le $y1; $y++) { for ($x=$x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt $COLS -and $y -ge 0 -and $y -lt $ROWS) { $blocked[$y*$COLS+$x] = $true } } }
}
foreach ($b in $town.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y=$y0; $y -le $y1; $y++) { for ($x=$x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt $COLS -and $y -ge 0 -and $y -lt $ROWS) { $blocked[$y*$COLS+$x] = $true } } }
}
foreach ($c in $world.water) {
    $cx = [int][Math]::Floor([double]$c.x); $cy = [int][Math]::Floor([double]$c.y)
    if ($cx -ge 0 -and $cx -lt $COLS -and $cy -ge 0 -and $cy -lt $ROWS) { $blocked[$cy*$COLS+$cx] = $true }
}

function Test-Rect([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 1 -or $ty -lt 1) { return $false }
    if (($tx + $tw) -gt ($COLS - 1)) { return $false }
    if (($ty + $td) -gt ($ROWS - 1)) { return $false }
    for ($y=$ty; $y -lt ($ty+$td); $y++) { for ($x=$tx; $x -lt ($tx+$tw); $x++) {
        $ix = $y*$COLS+$x
        if ($blocked[$ix] -or $road[$ix]) { return $false }
    } }
    return $true
}

function Get-RoadSides([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $sides = @()
    # south = +Z, high y edge
    $ok = $true
    for ($x=$tx; $x -lt ($tx+$tw); $x++) { if (-not $road[($ty+$td)*$COLS+$x]) { $ok = $false; break } }
    if ($ok) { $sides += 'S' }
    $ok = $true
    for ($x=$tx; $x -lt ($tx+$tw); $x++) { if (-not $road[($ty-1)*$COLS+$x]) { $ok = $false; break } }
    if ($ok) { $sides += 'N' }
    $ok = $true
    for ($y=$ty; $y -lt ($ty+$td); $y++) { if (-not $road[$y*$COLS+($tx-1)]) { $ok = $false; break } }
    if ($ok) { $sides += 'W' }
    $ok = $true
    for ($y=$ty; $y -lt ($ty+$td); $y++) { if (-not $road[$y*$COLS+($tx+$tw)]) { $ok = $false; break } }
    if ($ok) { $sides += 'E' }
    return $sides
}

$models = @(
    @{n='shop_main_street'; w=16; d=9},
    @{n='shop_corner_diner'; w=14; d=11},
    @{n='shop_grocery'; w=18; d=14},
    @{n='shop_arcade'; w=12; d=6},
    @{n='public_police_station'; w=14; d=12}
)

foreach ($m in $models) {
    Write-Output "=== $($m.n)  $($m.w) x $($m.d) ==="
    $tw = [int][Math]::Ceiling($m.w / $TILE); $td = [int][Math]::Ceiling($m.d / $TILE)
    $cands = @()
    foreach ($rot in @($false, $true)) {
        $rw = if ($rot) { $td } else { $tw }
        $rd = if ($rot) { $tw } else { $td }
        for ($ty=1; $ty -lt ($ROWS-$rd); $ty++) { for ($tx=1; $tx -lt ($COLS-$rw); $tx++) {
            if (-not (Test-Rect $tx $ty $rw $rd)) { continue }
            $s = Get-RoadSides $tx $ty $rw $rd
            if ($s.Count -eq 0) { continue }
            # interior distance to core
            $mx = ($tx + $rw/2.0) * $TILE; $my = ($ty + $rd/2.0) * $TILE
            $dist = [Math]::Sqrt([Math]::Pow($mx-336,2) + [Math]::Pow($my-192,2))
            $cands += [pscustomobject]@{
                tx=$tx; ty=$ty; rw=$rw; rd=$rd; rot=$rot; sides=($s -join ''); mx=$mx; my=$my; dist=[Math]::Round($dist,0)
            }
        } }
    }
    Write-Output ("candidates: {0}" -f $cands.Count)
    $cands | Sort-Object dist | Select-Object -First 12 | ForEach-Object {
        Write-Output ("  tile=({0},{1}) {2}x{3} rot={4} sides={5} world=({6},{7}) dist={8}" -f $_.tx,$_.ty,$_.rw,$_.rd,$_.rot,$_.sides,$_.mx,$_.my,$_.dist)
    }
}