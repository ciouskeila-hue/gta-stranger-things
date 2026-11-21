$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$hard   = New-Object 'bool[]' 16128
$street = New-Object 'bool[]' 16128
$water  = New-Object 'bool[]' 16128
$forest = New-Object 'bool[]' 16128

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

$runH = New-Object 'int[]' 16128
$runV = New-Object 'int[]' 16128
for ($y = 0; $y -lt 96; $y++) {
    $x = 0
    while ($x -lt 168) {
        if ($street[$y * 168 + $x]) {
            $s = $x
            while ($x -lt 168 -and $street[$y * 168 + $x]) { $x++ }
            for ($k = $s; $k -lt $x; $k++) { $runH[$y * 168 + $k] = $x - $s }
        } else { $x++ }
    }
}
for ($x = 0; $x -lt 168; $x++) {
    $y = 0
    while ($y -lt 96) {
        if ($street[$y * 168 + $x]) {
            $s = $y
            while ($y -lt 96 -and $street[$y * 168 + $x]) { $y++ }
            for ($k = $s; $k -lt $y; $k++) { $runV[$k * 168 + $x] = $y - $s }
        } else { $y++ }
    }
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
# Returns the run length in metres if the full side borders contiguous street, else -1.
function Front-Run([int]$tx, [int]$ty, [int]$tw, [int]$td, [string]$side) {
    if ($side -eq 'S') { $yy = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[$yy * 168 + $x]) { return -1 } }; return $runH[$yy * 168 + ($tx + [int]($tw / 2))] * 4 }
    if ($side -eq 'N') { $yy = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[$yy * 168 + $x]) { return -1 } }; return $runH[$yy * 168 + ($tx + [int]($tw / 2))] * 4 }
    if ($side -eq 'E') { $xx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + $xx]) { return -1 } }; return $runV[($ty + [int]($td / 2)) * 168 + $xx] * 4 }
    if ($side -eq 'W') { $xx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + $xx]) { return -1 } }; return $runV[($ty + [int]($td / 2)) * 168 + $xx] * 4 }
    return -1
}

$models = @(
    @{ n = 'shop_main_street';      w = 16; d = 9 },
    @{ n = 'shop_corner_diner';     w = 14; d = 11 },
    @{ n = 'shop_grocery';          w = 18; d = 14 },
    @{ n = 'shop_arcade';           w = 12; d = 6 },
    @{ n = 'public_police_station'; w = 14; d = 12 }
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
            $fr = Front-Run $tx $ty $tw $td $f.side
            if ($fr -lt 0) { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dx = $mx + $f.w * 0.5 - 330.0
            $dy = $my + $f.d * 0.5 - 115.0
            $d2 = [Math]::Round([Math]::Sqrt($dx * $dx + $dy * $dy))
            $rows.Add([pscustomobject]@{ x = $mx; y = $my; w = $f.w; d = $f.d; yaw = $f.yaw; side = $f.side; forest = $fc; dist = $d2; front = $fr })
        } }
    }
    Write-Output ("  total=" + $rows.Count)
    $shown = New-Object 'System.Collections.Generic.List[object]'
    foreach ($r in ($rows | Sort-Object -Property @{Expression = { $_.front }; Descending = $true }, @{Expression = { $_.dist }; Descending = $false })) {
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
        Write-Output ("  (" + $p.x + "," + $p.y + ") " + $p.w + "x" + $p.d + " yaw=" + $p.yaw + " street=" + $p.side + " front=" + $p.front + "m forest=" + $p.forest + " distCore=" + $p.dist)
    }
}