$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$N = 16128
$blocked = New-Object 'bool[]' $N   # building footprint (town or world3d parcel)
$street  = New-Object 'bool[]' $N   # road / roadmark / pave: not buildable, but counts as frontage

foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) {
        $street[$cy * 168 + $cx] = $true
    }
}
foreach ($b in ($world.buildings + $town.buildings)) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $blocked[$y * 168 + $x] = $true } } }
}

function Test-Free([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 1 -or $ty -lt 1 -or ($tx + $tw) -gt 167 -or ($ty + $td) -gt 95) { return $false }
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($blocked[$ix] -or $street[$ix]) { return $false } } }
    return $true
}

# A side counts as frontage when EVERY cell along it is street.
function Get-Sides([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $s = @()
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty + $td) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $s += 'S' }
    $ok = $true
    for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty - 1) * 168 + $x]) { $ok = $false; break } }
    if ($ok) { $s += 'N' }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx - 1)]) { $ok = $false; break } }
    if ($ok) { $s += 'W' }
    $ok = $true
    for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx + $tw)]) { $ok = $false; break } }
    if ($ok) { $s += 'E' }
    return ($s -join '')
}

# Footprint options per model: (label, model w, model d, footprint w, footprint d, quarter turn)
$models = @(
    @{ n = 'shop_main_street';     opts = @(@{ l = '16x9';  w = 16; d = 9 },  @{ l = '9x16';  w = 9;  d = 16 }) },
    @{ n = 'shop_corner_diner';    opts = @(@{ l = '14x11'; w = 14; d = 11 }, @{ l = '11x14'; w = 11; d = 14 }) },
    @{ n = 'shop_grocery';         opts = @(@{ l = '18x14'; w = 18; d = 14 }, @{ l = '14x18'; w = 14; d = 18 }) },
    @{ n = 'shop_arcade';          opts = @(@{ l = '12x6';  w = 12; d = 6 },  @{ l = '6x12';  w = 6;  d = 12 }) },
    @{ n = 'public_police_station'; opts = @(@{ l = '14x12'; w = 14; d = 12 }, @{ l = '12x14'; w = 12; d = 14 }) }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " ===")
    foreach ($o in $m.opts) {
        $tw = [int][Math]::Ceiling($o.w / $TILE)
        $td = [int][Math]::Ceiling($o.d / $TILE)
        $best = @{}
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            if (-not (Test-Free $tx $ty $tw $td)) { continue }
            $sides = Get-Sides $tx $ty $tw $td
            if ($sides -eq '') { continue }
            # Road on the S edge only is the ideal frontage because the models
            # face +Z; keep every side so a 180 turn stays available.
            if ($best.ContainsKey($sides)) { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $best[$sides] = @{ tx = $tx; ty = $ty; mx = $mx; my = $my; w = $o.w; d = $o.d }
        } }
        $keys = $best.Keys | Sort-Object
        foreach ($k in $keys) {
            $b = $best[$k]
            $score = [Math]::Sqrt([Math]::Pow($b.mx + $b.w / 2 - 340, 2) + [Math]::Pow($b.my + $b.d / 2 - 120, 2))
            Write-Output ("  " + $o.l + " sides=" + $k + " origin=(" + [int]$b.mx + "," + [int]$b.my + ") centre=(" + [int]($b.mx + $b.w / 2) + "," + [int]($b.my + $b.d / 2) + ") d=" + [int]$score)
        }
    }
}