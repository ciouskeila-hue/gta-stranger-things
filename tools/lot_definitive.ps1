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

# usable = not building, not road, not water. Forest is tolerated and counted.
function Test-Rect([int]$tx, [int]$ty, [int]$tw, [int]$td, [int]$maxForestPct) {
    if ($tx -lt 1 -or $ty -lt 1 -or ($tx + $tw) -gt 167 -or ($ty + $td) -gt 95) { return -1 }
    $f = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($hard[$ix] -or $water[$ix]) { return -1 }
        if ($forest[$ix]) { $f = $f + 1 }
    } }
    if (($f * 100) -gt ($maxForestPct * $tw * $td)) { return -1 }
    return $f
}
function Get-Streets([int]$tx, [int]$ty, [int]$tw, [int]$td) {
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

# Model footprints -> tile sizes per orientation
$models = @(
    @{ n = 'main_street 16x9';  w = 16; d = 9 },
    @{ n = 'diner 14x11';      w = 14; d = 11 },
    @{ n = 'grocery 18x14';    w = 18; d = 14 },
    @{ n = 'arcade 12x6';      w = 12; d = 6 },
    @{ n = 'police 14x12';     w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " ===")
    $rows = New-Object 'System.Collections.Generic.List[object]'
    foreach ($o in @(@{ rot = $false; w = $m.w; d = $m.d }, @{ rot = $true; w = $m.d; d = $m.w })) {
        $tw = [int][Math]::Ceiling($o.w / 4); $td = [int][Math]::Ceiling($o.d / 4)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            $fc = Test-Rect $tx $ty $tw $td 30
            if ($fc -lt 0) { continue }
            $s = Get-Streets $tx $ty $tw $td
            if ($s -eq '') { continue }
            $rows.Add([pscustomobject]@{
                x = $tx * 4; y = $ty * 4; w = $o.w; d = $o.d; rot = $o.rot
                streets = $s; forest = $fc; area = $tw * $td
            })
        } }
    }
    # Collapse to one entry per (streets, ~40m neighbourhood) to avoid noise.
    $picked = New-Object 'System.Collections.Generic.List[object]'
    foreach ($r in ($rows | Sort-Object -Property area -Descending)) {
        $near = $false
        foreach ($p in $picked) { if ([Math]::Abs($p.x - $r.x) -lt 28 -and [Math]::Abs($p.y - $r.y) -lt 28) { $near = $true; break } }
        if ($near) { continue }
        $picked.Add($r)
        if ($picked.Count -ge 12) { break }
    }
    Write-Output ("  candidates=" + $rows.Count)
    foreach ($p in $picked) {
        Write-Output ("  (" + $p.x + "," + $p.y + ") " + $p.w + "x" + $p.d + " streets=" + $p.streets + " forest=" + $p.forest)
    }
}