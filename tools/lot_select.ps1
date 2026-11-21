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

# Geometry of the model: storefront is on its +Z face.
# yaw 0   -> storefront +Z -> street must be the lot's SOUTH edge -> footprint (w x d)
# yaw 90  -> storefront +X -> street must be the lot's EAST edge  -> footprint (d x w)
# yaw 180 -> storefront -Z -> street must be the lot's NORTH edge -> footprint (w x d)
# yaw 270 -> storefront -X -> street must be the lot's WEST edge  -> footprint (d x w)
$faces = @(
    @{ yaw = 0;   side = 'S'; swap = $false },
    @{ yaw = 90;  side = 'E'; swap = $true },
    @{ yaw = 180; side = 'N'; swap = $false },
    @{ yaw = 270; side = 'W'; swap = $true }
)

$models = @(
    @{ n = 'shop_main_street';      w = 16; d = 9;  want = 'main' },
    @{ n = 'shop_corner_diner';     w = 14; d = 11; want = 'corner' },
    @{ n = 'shop_grocery';          w = 18; d = 14; want = 'grocery' },
    @{ n = 'shop_arcade';           w = 12; d = 6;  want = 'narrow' },
    @{ n = 'public_police_station'; w = 14; d = 12; want = 'civic' }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " ===")
    $all = New-Object 'System.Collections.Generic.List[object]'
    foreach ($f in $faces) {
        $fw = if ($f.swap) { $m.d } else { $m.w }
        $fd = if ($f.swap) { $m.w } else { $m.d }
        $tw = [int][Math]::Ceiling($fw / $TILE)
        $td = [int][Math]::Ceiling($fd / $TILE)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            $bad = $false; $fc = 0
            for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
                $ix = $y * 168 + $x
                if ($hard[$ix] -or $water[$ix]) { $bad = $true }
                elseif ($forest[$ix]) { $fc = $fc + 1 }
            } }
            if ($bad -or ($fc * 4 -gt ($tw * $td))) { continue }
            # the required street edge must be street for its whole length
            $ok = $true
            if ($f.side -eq 'S') { for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty + $td) * 168 + $x]) { $ok = $false; break } } }
            elseif ($f.side -eq 'N') { for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty - 1) * 168 + $x]) { $ok = $false; break } } }
            elseif ($f.side -eq 'E') { for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx + $tw)]) { $ok = $false; break } } }
            else { for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx - 1)]) { $ok = $false; break } } }
            if (-not $ok) { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dist = [Math]::Sqrt([Math]::Pow($mx + $fw / 2 - 330, 2) + [Math]::Pow($my + $fd / 2 - 100, 2))
            $all.Add([pscustomobject]@{ x = $mx; y = $my; w = $fw; d = $fd; yaw = $f.yaw; side = $f.side; forest = $fc; dist = $dist })
        } }
    }
    Write-Output ("  n=" + $all.Count)
    $picked = New-Object 'System.Collections.Generic.List[object]'
    foreach ($c in ($all | Sort-Object -Property dist)) {
        $near = $false
        foreach ($p in $picked) { if ([Math]::Abs($p.x - $c.x) -lt 36 -and [Math]::Abs($p.y - $c.y) -lt 36) { $near = $true; break } }
        if ($near) { continue }
        $picked.Add($c)
        if ($picked.Count -ge 8) { break }
    }
    foreach ($p in $picked) {
        Write-Output ("  origin=(" + [int]$p.x + "," + [int]$p.y + ") " + $p.w + "x" + $p.d + " yaw=" + $p.yaw + " street=" + $p.side + " forest=" + $p.forest + " d=" + [int]$p.dist)
    }
}