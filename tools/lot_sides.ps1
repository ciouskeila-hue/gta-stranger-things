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

$models = @(
    @{ n = 'main';    w = 16; d = 9 },
    @{ n = 'diner';   w = 14; d = 11 },
    @{ n = 'grocery'; w = 18; d = 14 },
    @{ n = 'arcade';  w = 12; d = 6 },
    @{ n = 'police';  w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " ===")
    $rows = New-Object 'System.Collections.Generic.List[object]'
    foreach ($yaw in @(0, 90, 180, 270)) {
        $w = if ($yaw % 180 -eq 0) { $m.w } else { $m.d }
        $d = if ($yaw % 180 -eq 0) { $m.d } else { $m.w }
        $tw = [int][Math]::Ceiling($w / $TILE)
        $td = [int][Math]::Ceiling($d / $TILE)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            $bad = $false; $fc = 0
            for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
                $ix = $y * 168 + $x
                if ($hard[$ix] -or $water[$ix]) { $bad = $true }
                elseif ($forest[$ix]) { $fc = $fc + 1 }
            } }
            if ($bad) { continue }
            if ($fc * 4 -gt ($tw * $td)) { continue }
            $s = Get-Sides $tx $ty $tw $td
            if ($s -eq '') { continue }
            $mx = $tx * $TILE; $my = $ty * $TILE
            $dist = [Math]::Sqrt([Math]::Pow($mx + $w / 2 - 330, 2) + [Math]::Pow($my + $d / 2 - 110, 2))
            $rows.Add([pscustomobject]@{ x = $mx; y = $my; w = $w; d = $d; yaw = $yaw; sides = $s; forest = $fc; dist = $dist })
        } }
    }
    Write-Output ("  n=" + $rows.Count)
    # Prefer lots whose frontage is on the SOUTH edge: the model faces +Z at yaw 0.
    $pref = $rows | Where-Object { $_.sides -match 'S' } | Sort-Object -Property dist | Select-Object -First 8
    Write-Output "  -- south frontage (yaw 0) --"
    foreach ($r in $pref) {
        Write-Output ("    (" + [int]$r.x + "," + [int]$r.y + ") " + $r.w + "x" + $r.d + " yaw=" + $r.yaw + " sides=" + $r.sides + " forest=" + $r.forest + " d=" + [int]$r.dist)
    }
    Write-Output "  -- east frontage (yaw 90) --"
    foreach ($r in ($rows | Where-Object { $_.sides -match 'E' } | Sort-Object -Property dist | Select-Object -First 5)) {
        Write-Output ("    (" + [int]$r.x + "," + [int]$r.y + ") " + $r.w + "x" + $r.d + " yaw=" + $r.yaw + " sides=" + $r.sides + " forest=" + $r.forest + " d=" + [int]$r.dist)
    }
    Write-Output "  -- west frontage (yaw 270) --"
    foreach ($r in ($rows | Where-Object { $_.sides -match 'W' } | Sort-Object -Property dist | Select-Object -First 5)) {
        Write-Output ("    (" + [int]$r.x + "," + [int]$r.y + ") " + $r.w + "x" + $r.d + " yaw=" + $r.yaw + " sides=" + $r.sides + " forest=" + $r.forest + " d=" + [int]$r.dist)
    }
}