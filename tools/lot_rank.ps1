$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$N = 16128
$hard    = New-Object 'bool[]' $N   # building or road: absolutely cannot build
$street  = New-Object 'bool[]' $N
$forest  = New-Object 'bool[]' $N
$water   = New-Object 'bool[]' $N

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

function Score-Rect([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 1 -or $ty -lt 1 -or ($tx + $tw) -gt 167 -or ($ty + $td) -gt 95) { return -1 }
    $f = 0; $w = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($hard[$ix]) { return -1 }
        if ($water[$ix]) { return -1 }
        if ($forest[$ix]) { $f = $f + 1 }
    } }
    $cells = $tw * $td
    if ($f * 2 -gt $cells) { return -1 }   # more than half forest: a park, leave it
    return $f
}

function Get-FrontYaw([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $out = @()
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty + $td) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $out += 0 }
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty - 1) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $out += 180 }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx + $tw)]) { $ok = $false; break } }
    if ($ok) { $out += 90 }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx - 1)]) { $ok = $false; break } }
    if ($ok) { $out += 270 }
    return $out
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
            $fc = Score-Rect $tx $ty $tw $td
            if ($fc -lt 0) { continue }
            $ys = Get-FrontYaw $tx $ty $tw $td
            if (-not ($ys -contains $yaw)) { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dist = [Math]::Sqrt([Math]::Pow($mx + $w / 2 - 340, 2) + [Math]::Pow($my + $d / 2 - 120, 2))
            $all.Add([pscustomobject]@{ x = $mx; y = $my; w = $w; d = $d; yaw = $yaw; forest = $fc; dist = $dist; score = ($dist + $fc * 6) })
        } }
    }
    Write-Output ("  candidates: " + $all.Count)
    $picked = New-Object 'System.Collections.Generic.List[object]'
    foreach ($c in ($all | Sort-Object -Property score)) {
        $near = $false
        foreach ($p in $picked) {
            if ([Math]::Abs($p.x - $c.x) -lt 40 -and [Math]::Abs($p.y - $c.y) -lt 40) { $near = $true; break }
        }
        if ($near) { continue }
        $picked.Add($c)
        if ($picked.Count -ge 10) { break }
    }
    foreach ($p in $picked) {
        Write-Output ("  origin=(" + [int]$p.x + "," + [int]$p.y + ") " + $p.w + "x" + $p.d + " yaw=" + $p.yaw + " forestCells=" + $p.forest + " dist=" + [int]$p.dist)
    }
}