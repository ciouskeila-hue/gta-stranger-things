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

# A lot is buildable when no hard cell and no water inside, and at most a quarter
# of it is forest (a park edge is fine, a thicket is not).
function Test-Ok([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 1 -or $ty -lt 1 -or ($tx + $tw) -gt 167 -or ($ty + $td) -gt 95) { return -1 }
    $f = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($hard[$ix] -or $water[$ix]) { return -1 }
        if ($forest[$ix]) { $f = $f + 1 }
    } }
    if ($f * 4 -gt ($tw * $td)) { return -1 }
    return $f
}

function Get-StreetSides([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $n = 0
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty + $td) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $n = $n + 1 }
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty - 1) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $n = $n + 1 }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx + $tw)]) { $ok = $false; break } }
    if ($ok) { $n = $n + 1 }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx - 1)]) { $ok = $false; break } }
    if ($ok) { $n = $n + 1 }
    return $n
}

$models = @(
    @{ n = 'shop_main_street';      w = 16; d = 9 },
    @{ n = 'shop_corner_diner';     w = 14; d = 11 },
    @{ n = 'shop_grocery';          w = 18; d = 14 },
    @{ n = 'shop_arcade';           w = 12; d = 6 },
    @{ n = 'public_police_station'; w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " ===")
    $all = New-Object 'System.Collections.Generic.List[object]'
    foreach ($yaw in @(0, 90, 180, 270)) {
        $w = if ($yaw % 180 -eq 0) { $m.w } else { $m.d }
        $d = if ($yaw % 180 -eq 0) { $m.d } else { $m.w }
        $tw = [int][Math]::Ceiling($w / $TILE)
        $td = [int][Math]::Ceiling($d / $TILE)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            $f = Test-Ok $tx $ty $tw $td
            if ($f -lt 0) { continue }
            $sides = Get-StreetSides $tx $ty $tw $td
            if ($sides -lt 1) { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dist = [Math]::Sqrt([Math]::Pow($mx + $w / 2 - 340, 2) + [Math]::Pow($my + $d / 2 - 120, 2))
            $all.Add([pscustomobject]@{ x = $mx; y = $my; w = $w; d = $d; yaw = $yaw; sides = $sides; forest = $f; dist = $dist })
        } }
    }
    Write-Output ("  total=" + $all.Count)
    Write-Output "  --- best with TWO street sides (corner) ---"
    foreach ($c in ($all | Where-Object { $_.sides -ge 2 } | Sort-Object -Property dist | Select-Object -First 6)) {
        Write-Output ("    origin=(" + [int]$c.x + "," + [int]$c.y + ") " + $c.w + "x" + $c.d + " yaw=" + $c.yaw + " sides=" + $c.sides + " forest=" + $c.forest + " d=" + [int]$c.dist)
    }
    Write-Output "  --- best overall by distance ---"
    foreach ($c in ($all | Sort-Object -Property dist | Select-Object -First 6)) {
        Write-Output ("    origin=(" + [int]$c.x + "," + [int]$c.y + ") " + $c.w + "x" + $c.d + " yaw=" + $c.yaw + " sides=" + $c.sides + " forest=" + $c.forest + " d=" + [int]$c.dist)
    }
}