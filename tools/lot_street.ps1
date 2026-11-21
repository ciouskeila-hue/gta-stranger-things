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
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($hard[$ix] -or $water[$ix]) { return $false }
    } }
    return $true
}
function Test-Frontage([int]$tx, [int]$ty, [int]$tw, [int]$td, [string]$side) {
    if ($side -eq 'S') { for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty + $td) * 168 + $x]) { return $false } } ; return $true }
    if ($side -eq 'N') { for ($x = $tx; $x -lt ($tx + $tw); $x++) { if (-not $street[($ty - 1) * 168 + $x]) { return $false } } ; return $true }
    if ($side -eq 'E') { for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx + $tw)]) { return $false } } ; return $true }
    if ($side -eq 'W') { for ($y = $ty; $y -lt ($ty + $td); $y++) { if (-not $street[$y * 168 + ($tx - 1)]) { return $false } } ; return $true }
    return $false
}
function Count-Forest([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    $f = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        if ($forest[$y * 168 + $x]) { $f = $f + 1 } } }
    return $f
}

$models = @(
    @{ n = 'main';    w = 16; d = 9 },
    @{ n = 'diner';   w = 14; d = 11 },
    @{ n = 'grocery'; w = 18; d = 14 },
    @{ n = 'arcade';  w = 12; d = 6 },
    @{ n = 'police';  w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " (" + $m.w + "x" + $m.d + ") ===")
    foreach ($f in @(@{ yaw = 0; side = 'S'; w = $m.w; d = $m.d }, @{ yaw = 180; side = 'N'; w = $m.w; d = $m.d }, @{ yaw = 90; side = 'E'; w = $m.d; d = $m.w }, @{ yaw = 270; side = 'W'; w = $m.d; d = $m.w })) {
        $tw = [int][Math]::Ceiling($f.w / 4); $td = [int][Math]::Ceiling($f.d / 4)
        $hits = New-Object 'System.Collections.Generic.List[object]'
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            if (-not (Test-Ok $tx $ty $tw $td)) { continue }
            if (-not (Test-Frontage $tx $ty $tw $td $f.side)) { continue }
            $fc = Count-Forest $tx $ty $tw $td
            if ($fc * 3 -gt ($tw * $td)) { continue }
            $mx = $tx * 4; $my = $ty * 4
            # downtown core: 240..460 x 20..200
            $inCore = ($mx -ge 220 -and $mx -le 470 -and $my -ge 10 -and $my -le 210)
            $hits.Add([pscustomobject]@{ x = $mx; y = $my; w = $f.w; d = $f.d; yaw = $f.yaw; side = $f.side; forest = $fc; core = $inCore })
        } }
        $coreHits = $hits | Where-Object { $_.core }
        Write-Output ("  yaw=" + $f.yaw + " street=" + $f.side + " total=" + $hits.Count + " downtown=" + $coreHits.Count)
        foreach ($c in ($coreHits | Sort-Object -Property { $_.forest } | Select-Object -First 6)) {
            Write-Output ("     (" + $c.x + "," + $c.y + ") " + $c.w + "x" + $c.d + " forest=" + $c.forest)
        }
    }
}