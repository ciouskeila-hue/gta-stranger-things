$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$N = 16128
$blocked = New-Object 'bool[]' $N
$street  = New-Object 'bool[]' $N

foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $street[$cy * 168 + $cx] = $true }
}
foreach ($b in $town.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $blocked[$y * 168 + $x] = $true } } }
}
foreach ($f in $world.forest) {
    $cx = [int][Math]::Floor([double]$f.x); $cy = [int][Math]::Floor([double]$f.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $blocked[$cy * 168 + $cx] = $true }
}
foreach ($c in $world.water) {
    $cx = [int][Math]::Floor([double]$c.x); $cy = [int][Math]::Floor([double]$c.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $blocked[$cy * 168 + $cx] = $true }
}

function Test-FullFree([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 1 -or $ty -lt 1 -or ($tx + $tw) -gt 167 -or ($ty + $td) -gt 95) { return $false }
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($blocked[$ix] -or $street[$ix]) { return $false } } }
    return $true
}

# Storefront faces +Z at yaw 0. yaw 90 -> +X, 180 -> -Z, 270 -> -X.
function Get-FrontSides([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $res = @()
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty + $td) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $res += '0' }        # south edge street, yaw 0
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty - 1) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $res += '180' }      # north edge street, yaw 180
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx + $tw)]) { $ok = $false; break } }
    if ($ok) { $res += '90' }       # east edge street, yaw 90
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx - 1)]) { $ok = $false; break } }
    if ($ok) { $res += '270' }      # west edge street, yaw 270
    return $res
}

$models = @(
    @{ n = 'shop_main_street';      w = 16; d = 9;  hint = @{ x = 340; y = 110 } },
    @{ n = 'shop_corner_diner';     w = 14; d = 11; hint = @{ x = 340; y = 110 } },
    @{ n = 'shop_grocery';          w = 18; d = 14; hint = @{ x = 340; y = 110 } },
    @{ n = 'shop_arcade';           w = 12; d = 6;  hint = @{ x = 340; y = 110 } },
    @{ n = 'public_police_station'; w = 14; d = 12; hint = @{ x = 340; y = 110 } }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + "  " + $m.w + " x " + $m.d + " ===")
    foreach ($yaw in @(0, 90, 180, 270)) {
        $w = if ($yaw % 180 -eq 0) { $m.w } else { $m.d }
        $d = if ($yaw % 180 -eq 0) { $m.d } else { $m.w }
        $tw = [int][Math]::Ceiling($w / $TILE)
        $td = [int][Math]::Ceiling($d / $TILE)
        $list = New-Object 'System.Collections.Generic.List[object]'
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            if (-not (Test-FullFree $tx $ty $tw $td)) { continue }
            $sides = Get-FrontSides $tx $ty $tw $td
            if (-not ($sides -contains [string]$yaw)) { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dist = [Math]::Sqrt([Math]::Pow($mx + $w / 2 - $m.hint.x, 2) + [Math]::Pow($my + $d / 2 - $m.hint.y, 2))
            $list.Add([pscustomobject]@{ x = $mx; y = $my; w = $w; d = $d; dist = $dist })
        } }
        Write-Output ("  yaw=" + $yaw + " footprint=" + $w + "x" + $d + " n=" + $list.Count)
        foreach ($b in ($list | Sort-Object -Property dist | Select-Object -First 4)) {
            Write-Output ("     origin=(" + [int]$b.x + "," + [int]$b.y + ") centre=(" + [int]($b.x + $b.w / 2) + "," + [int]($b.y + $b.d / 2) + ") d=" + [int]$b.dist)
        }
    }
}