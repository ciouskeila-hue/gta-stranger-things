$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$N = 16128
$blocked = New-Object 'bool[]' $N   # drawn town.json building segments only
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

function Test-Free([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 1 -or $ty -lt 1 -or ($tx + $tw) -gt 167 -or ($ty + $td) -gt 95) { return $false }
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($blocked[$ix] -or $street[$ix]) { return $false } } }
    return $true
}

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

$models = @(
    @{ n = 'shop_main_street';     w = 16; d = 9 },
    @{ n = 'shop_corner_diner';    w = 14; d = 11 },
    @{ n = 'shop_grocery';         w = 18; d = 14 },
    @{ n = 'shop_arcade';          w = 12; d = 6 },
    @{ n = 'public_police_station'; w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + "  " + $m.w + " x " + $m.d + " ===")
    foreach ($rot in @($false, $true)) {
        $w = if ($rot) { $m.d } else { $m.w }
        $d = if ($rot) { $m.w } else { $m.d }
        $tw = [int][Math]::Ceiling($w / $TILE)
        $td = [int][Math]::Ceiling($d / $TILE)
        $seen = @{}
        $list = New-Object 'System.Collections.Generic.List[object]'
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            if (-not (Test-Free $tx $ty $tw $td)) { continue }
            $sides = Get-Sides $tx $ty $tw $td
            if ($sides -eq '') { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dist = [Math]::Sqrt([Math]::Pow($mx + $w / 2 - 340, 2) + [Math]::Pow($my + $d / 2 - 120, 2))
            $list.Add([pscustomobject]@{ sides = $sides; x = $mx; y = $my; w = $w; d = $d; dist = $dist })
        } }
        # One representative per side-combo, closest to downtown.
        foreach ($g in ($list | Group-Object -Property sides)) {
            $b = $g.Group | Sort-Object -Property dist | Select-Object -First 1
            Write-Output ("  " + $w + "x" + $d + " sides=" + $b.sides + " origin=(" + [int]$b.x + "," + [int]$b.y + ") centre=(" + [int]($b.x + $w / 2) + "," + [int]($b.y + $d / 2) + ") d=" + [int]$b.dist + "  n=" + $g.Count)
        }
    }
}