$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$hard   = New-Object 'bool[]' 16128
$street = New-Object 'bool[]' 16128
$water  = New-Object 'bool[]' 16128
$forest = New-Object 'bool[]' 16128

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
# Fraction of a side that is street (0..1).
function Side-Cover([int]$tx, [int]$ty, [int]$tw, [int]$td, [string]$side) {
    if ($side -eq 'S') { $c = 0; $yy = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { if ($street[$yy * 168 + $x]) { $c++ } }; return [double]$c / $tw }
    if ($side -eq 'N') { $c = 0; $yy = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { if ($street[$yy * 168 + $x]) { $c++ } }; return [double]$c / $tw }
    if ($side -eq 'E') { $c = 0; $xx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { if ($street[$y * 168 + $xx]) { $c++ } }; return [double]$c / $td }
    if ($side -eq 'W') { $c = 0; $xx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { if ($street[$y * 168 + $xx]) { $c++ } }; return [double]$c / $td }
    return 0.0
}

$rots = @(
    @{ yaw = 0;   front = 'S'; w = 14; d = 11 },
    @{ yaw = 180; front = 'N'; w = 14; d = 11 },
    @{ yaw = 90;  front = 'E'; w = 11; d = 14 },
    @{ yaw = 270; front = 'W'; w = 11; d = 14 }
)
foreach ($r in $rots) {
    $tw = [int][Math]::Ceiling($r.w / $TILE); $td = [int][Math]::Ceiling($r.d / $TILE)
    $hits = New-Object 'System.Collections.Generic.List[object]'
    for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
        $fc = Test-Ok $tx $ty $tw $td
        if ($fc -lt 0) { continue }
        $fr = Side-Cover $tx $ty $tw $td $r.front
        if ($fr -lt 1.0) { continue }
        $bests = 0.0; $bestname = ''
        foreach ($s in @('S', 'N', 'E', 'W')) {
            if ($s -eq $r.front) { continue }
            $c = Side-Cover $tx $ty $tw $td $s
            if ($c -gt $bests) { $bests = $c; $bestname = $s }
        }
        if ($bestname -eq '' -or $bests -lt 0.5) { continue }
        $mx = $tx * $TILE; $my = $ty * $TILE
        $dx = $mx + $r.w * 0.5 - 330.0; $dy = $my + $r.d * 0.5 - 115.0
        $d2 = [Math]::Round([Math]::Sqrt($dx * $dx + $dy * $dy))
        $hits.Add([pscustomobject]@{ x = $mx; y = $my; w = $r.w; d = $r.d; yaw = $r.yaw; front = $r.front; side2 = $bestname; cover2 = [Math]::Round($bests, 2); forest = $fc; dist = $d2 })
    } }
    "=== diner 14x11 yaw=$($r.yaw) front=$($r.front)  corner candidates=$($hits.Count) ==="
    $shown = New-Object 'System.Collections.Generic.List[object]'
    foreach ($h in ($hits | Sort-Object -Property @{Expression = { $_.cover2 }; Descending = $true }, @{Expression = { $_.dist }; Descending = $false })) {
        $near = $false
        foreach ($p in $shown) { if ([Math]::Abs($p.x - $h.x) -lt 20 -and [Math]::Abs($p.y - $h.y) -lt 20) { $near = $true; break } }
        if ($near) { continue }
        $shown.Add($h)
        if ($shown.Count -ge 8) { break }
    }
    foreach ($h in $shown) { "  ($($h.x),$($h.y)) $($h.w)x$($h.d) front=$($h.front) side2=$($h.side2) cover2=$($h.cover2) forest=$($h.forest) distCore=$($h.dist)" }
}