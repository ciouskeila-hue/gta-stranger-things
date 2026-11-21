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
function Get-Sides([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $s = ''
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty + $td) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $s = $s + 'S' }
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty - 1) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $s = $s + 'N' }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx + $tw)]) { $ok = $false; break } }
    if ($ok) { $s = $s + 'E' }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx - 1)]) { $ok = $false; break } }
    if ($ok) { $s = $s + 'W' }
    return $s
}

# yaw chosen so the model's +Z storefront lands on the street side.
$sideToYaw = @{ S = 0; E = 90; N = 180; W = 270 }

$models = @(
    @{ n = 'shop_main_street';      w = 16; d = 9 },
    @{ n = 'shop_corner_diner';     w = 14; d = 11 },
    @{ n = 'shop_grocery';          w = 18; d = 14 },
    @{ n = 'shop_arcade';           w = 12; d = 6 },
    @{ n = 'public_police_station'; w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " ===")
    foreach ($f in @(@{ yaw = 0; w = $m.w; d = $m.d }, @{ yaw = 90; w = $m.d; d = $m.w })) {
        $tw = [int][Math]::Ceiling($f.w / $TILE)
        $td = [int][Math]::Ceiling($f.d / $TILE)
        $out = New-Object 'System.Collections.Generic.List[object]'
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            $fc = Test-Ok $tx $ty $tw $td
            if ($fc -lt 0) { continue }
            $s = Get-Sides $tx $ty $tw $td
            # corner: frontage on a side the model can turn to, plus a second street
            $orient = $false
            if ($f.yaw -eq 0 -and ($s -match 'S' -or $s -match 'N')) { $orient = $true }
            if ($f.yaw -eq 90 -and ($s -match 'E' -or $s -match 'W')) { $orient = $true }
            if (-not $orient) { continue }
            if ($s.Length -lt 2) { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dist = [Math]::Sqrt([Math]::Pow($mx + $f.w / 2 - 330, 2) + [Math]::Pow($my + $f.d / 2 - 110, 2))
            $out.Add([pscustomobject]@{ x = $mx; y = $my; w = $f.w; d = $f.d; yaw = $f.yaw; sides = $s; forest = $fc; dist = $dist })
        } }
        foreach ($c in ($out | Sort-Object -Property dist | Select-Object -First 5)) {
            # pick the S/N side for yaw0 and E/W for yaw90 to state the actual yaw
            $yy = $f.yaw
            if ($f.yaw -eq 0) { if ($c.sides -match 'N' -and -not ($c.sides -match 'S')) { $yy = 180 } }
            else { if ($c.sides -match 'W' -and -not ($c.sides -match 'E')) { $yy = 270 } }
            Write-Output ("  origin=(" + [int]$c.x + "," + [int]$c.y + ") " + $c.w + "x" + $c.d + " sides=" + $c.sides + " useYaw=" + $yy + " forest=" + $c.forest + " d=" + [int]$c.dist)
        }
    }
}