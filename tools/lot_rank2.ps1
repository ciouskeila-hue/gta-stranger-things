$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$hard   = New-Object 'bool[]' 16128
$street = New-Object 'bool[]' 16128
$forest = New-Object 'bool[]' 16128
$water  = New-Object 'bool[]' 16128

foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) {
        $hard[$cy * 168 + $cx] = $true; $street[$cy * 168 + $cx] = $true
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

function Test-Ok([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $f = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($hard[$ix] -or $water[$ix]) { return -1 }
        if ($forest[$ix]) { $f = $f + 1 }
    } }
    if ($f * 4 -gt ($tw * $td)) { return -1 }
    return $f
}
function Test-Front([int]$tx, [int]$ty, [int]$tw, [int]$td, [string]$side) {
    if ($side -eq 'S') { for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty + $td) * 168 + $x]) { return $false } } ; return $true }
    if ($side -eq 'N') { for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty - 1) * 168 + $x]) { return $false } } ; return $true }
    if ($side -eq 'E') { for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx + $tw)]) { return $false } } ; return $true }
    if ($side -eq 'W') { for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx - 1)]) { return $false } } ; return $true }
    return $false
}

# model native size, and for each yaw the occupied rect in tiles
$models = @(
    @{ n = 'shop_main_street';      w = 16; d = 9;  cat = 'main_street' },
    @{ n = 'shop_corner_diner';     w = 14; d = 11; cat = 'diner' },
    @{ n = 'shop_grocery';          w = 18; d = 14; cat = 'grocery' },
    @{ n = 'shop_arcade';           w = 12; d = 6;  cat = 'arcade' },
    @{ n = 'public_police_station'; w = 14; d = 12; cat = 'police' }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " native " + $m.w + "x" + $m.d + " ===")
    $rows = New-Object 'System.Collections.Generic.List[object]'
    foreach ($f in @(
        @{ yaw = 0;   side = 'S'; w = $m.w; d = $m.d },
        @{ yaw = 180; side = 'N'; w = $m.w; d = $m.d },
        @{ yaw = 90;  side = 'E'; w = $m.d; d = $m.w },
        @{ yaw = 270; side = 'W'; w = $m.d; d = $m.w })) {
        $tw = [int][Math]::Ceiling($f.w / $TILE)
        $td = [int][Math]::Ceiling($f.d / $TILE)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            $fc = Test-Ok $tx $ty $tw $td
            if ($fc -lt 0) { continue }
            if (-not (Test-Front $tx $ty $tw $td $f.side)) { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dx = $mx + $f.w * 0.5 - 330.0
            $dy = $my + $f.d * 0.5 - 115.0
            $d2 = [Math]::Round([Math]::Sqrt($dx * $dx + $dy * $dy))
            $rows.Add([pscustomobject]@{ x = $mx; y = $my; w = $f.w; d = $f.d; yaw = $f.yaw; side = $f.side; forest = $fc; dist = $d2 })
        } }
    }
    Write-Output ("  total=" + $rows.Count)
    $shown = New-Object 'System.Collections.Generic.List[object]'
    foreach ($r in ($rows | Sort-Object -Property dist)) {
        $near = $false
        foreach ($p in $shown) {
            $ax = [Math]::Abs($p.x - $r.x); $ay = [Math]::Abs($p.y - $r.y)
            if ($ax -lt 24 -and $ay -lt 24) { $near = $true; break }
        }
        if ($near) { continue }
        $shown.Add($r)
        if ($shown.Count -ge 8) { break }
    }
    foreach ($p in $shown) {
        Write-Output ("  (" + $p.x + "," + $p.y + ") " + $p.w + "x" + $p.d + " yaw=" + $p.yaw + " street=" + $p.side + " forest=" + $p.forest + " distCore=" + $p.dist)
    }
}