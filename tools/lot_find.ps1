$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$N = 16128
$blocked = New-Object 'bool[]' $N
$isRoad  = New-Object 'bool[]' $N
$isPave  = New-Object 'bool[]' $N

foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) {
        $ix = $cy * 168 + $cx
        if ([string]$r.c -eq 'pave') { $isPave[$ix] = $true } else { $isRoad[$ix] = $true }
    }
}
foreach ($b in ($world.buildings + $town.buildings)) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $blocked[$y * 168 + $x] = $true } } }
}

function Get-RoadSides([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $s = @()
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not ($isRoad[($ty + $td) * 168 + $x] -or $isPave[($ty + $td) * 168 + $x])) { $ok = $false; break } }
    if ($ok) { $s += 'S' }
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not ($isRoad[($ty - 1) * 168 + $x] -or $isPave[($ty - 1) * 168 + $x])) { $ok = $false; break } }
    if ($ok) { $s += 'N' }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not ($isRoad[$y * 168 + ($tx - 1)] -or $isPave[$y * 168 + ($tx - 1)])) { $ok = $false; break } }
    if ($ok) { $s += 'W' }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not ($isRoad[$y * 168 + ($tx + $tw)] -or $isPave[$y * 168 + ($tx + $tw)])) { $ok = $false; break } }
    if ($ok) { $s += 'E' }
    return ($s -join '')
}

function Test-Free([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 1 -or $ty -lt 1 -or ($tx + $tw) -gt 167 -or ($ty + $td) -gt 95) { return $false }
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($blocked[$ix] -or $isRoad[$ix] -or $isPave[$ix]) { return $false } } }
    return $true
}

$models = @(
    @{ n = 'shop_main_street';     w = 16; d = 9 },
    @{ n = 'shop_corner_diner';    w = 14; d = 11 },
    @{ n = 'shop_grocery';         w = 18; d = 14 },
    @{ n = 'shop_arcade';          w = 12; d = 6 },
    @{ n = 'public_police_station'; w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + "  " + $m.w + " x " + $m.d + " ===")
    $tw = [int][Math]::Ceiling($m.w / $TILE)
    $td = [int][Math]::Ceiling($m.d / $TILE)
    $hits = New-Object 'System.Collections.Generic.List[object]'
    for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
        if (-not (Test-Free $tx $ty $tw $td)) { continue }
        $sides = Get-RoadSides $tx $ty $tw $td
        if ($sides -eq '') { continue }
        $mx = ($tx + $tw / 2.0) * $TILE
        $my = ($ty + $td / 2.0) * $TILE
        # Prefer downtown (near 340,120) and directly-on-road.
        $dist = [Math]::Sqrt([Math]::Pow($mx - 340, 2) + [Math]::Pow($my - 120, 2))
        $hits.Add([pscustomobject]@{ tx = $tx; ty = $ty; sides = $sides; mx = $mx; my = $my; dist = $dist })
    } }
    Write-Output ("  raw hits: " + $hits.Count)
    # Report distinct clusters: greedily take the best, then drop anything within 30 m.
    $picked = New-Object 'System.Collections.Generic.List[object]'
    foreach ($h in ($hits | Sort-Object -Property dist)) {
        $near = $false
        foreach ($p in $picked) {
            if ([Math]::Abs($p.mx - $h.mx) -lt 34 -and [Math]::Abs($p.my - $h.my) -lt 34) { $near = $true; break }
        }
        if ($near) { continue }
        $picked.Add($h)
        if ($picked.Count -ge 8) { break }
    }
    foreach ($p in $picked) {
        Write-Output ("  x=" + [int]$p.mx + " y=" + [int]$p.my + "  sides=" + $p.sides + "  dist=" + [int]$p.dist + "  tile=(" + $p.tx + "," + $p.ty + ")")
    }
}