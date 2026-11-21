$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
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
    $cx = [int]([double]$f.x); $cy = [int]([double]$f.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $forest[$cy * 168 + $cx] = $true }
}
# water from the ground atlas, exactly as world_builder._build_water samples it
$img = [System.Drawing.Bitmap]::new('C:\Users\pc\gta-web\godot\assets\world\hawkins_world.png')
$pw = $img.Width; $ph = $img.Height
for ($r = 0; $r -lt 96; $r++) {
    for ($c = 0; $c -lt 168; $c++) {
        $u = [int]((($c + 0.5) / 168.0) * $pw); $v = [int]((($r + 0.5) / 96.0) * $ph)
        if ($u -ge $pw) { $u = $pw - 1 }
        if ($v -ge $ph) { $v = $ph - 1 }
        $px = $img.GetPixel($u, $v)
        if (([int]$px.B -gt 70) -and (([int]$px.B - [int]$px.G) -gt 18) -and (([int]$px.B - [int]$px.R) -gt 45)) {
            $water[$r * 168 + $c] = $true
        }
    }
}
$img.Dispose()

function Test-Clean([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        if ($hard[$ix] -or $water[$ix] -or $forest[$ix]) { return $false }
    } }
    return $true
}
function Front-Cover([int]$tx, [int]$ty, [int]$tw, [int]$td, [string]$side) {
    $c = 0; $t = 0
    if ($side -eq 'S') { $yy = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t++; if ($street[$yy * 168 + $x]) { $c++ } } }
    elseif ($side -eq 'N') { $yy = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t++; if ($street[$yy * 168 + $x]) { $c++ } } }
    elseif ($side -eq 'E') { $xx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t++; if ($street[$y * 168 + $xx]) { $c++ } } }
    else { $xx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t++; if ($street[$y * 168 + $xx]) { $c++ } } }
    return [double]$c / [double]$t
}

$models = @(
    @{ n = 'shop_main_street';      w = 16; d = 9 },
    @{ n = 'shop_corner_diner';     w = 14; d = 11 },
    @{ n = 'shop_grocery';          w = 18; d = 14 },
    @{ n = 'shop_arcade';           w = 12; d = 6 },
    @{ n = 'public_police_station'; w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " native " + $m.w + "x" + $m.d + " (clean = no building/road/water/forest) ===")
    $rows = New-Object 'System.Collections.Generic.List[object]'
    foreach ($f in @(
        @{ yaw = 0;   side = 'S'; w = $m.w; d = $m.d },
        @{ yaw = 180; side = 'N'; w = $m.w; d = $m.d },
        @{ yaw = 90;  side = 'E'; w = $m.d; d = $m.w },
        @{ yaw = 270; side = 'W'; w = $m.d; d = $m.w })) {
        $tw = [int][Math]::Ceiling($f.w / 4); $td = [int][Math]::Ceiling($f.d / 4)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            if (-not (Test-Clean $tx $ty $tw $td)) { continue }
            $cov = Front-Cover $tx $ty $tw $td $f.side
            if ($cov -lt 1.0) { continue }
            $sides = 0
            foreach ($s in @('S', 'N', 'E', 'W')) { if ((Front-Cover $tx $ty $tw $td $s) -ge 0.6) { $sides++ } }
            $mx = $tx * 4; $my = $ty * 4
            $dx = $mx + $f.w * 0.5 - 330.0; $dy = $my + $f.d * 0.5 - 115.0
            $rows.Add([pscustomobject]@{ x = $mx; y = $my; w = $f.w; d = $f.d; yaw = $f.yaw; side = $f.side; sides = $sides; dist = [Math]::Round([Math]::Sqrt($dx * $dx + $dy * $dy)) })
        } }
    }
    Write-Output ("  clean candidates=" + $rows.Count)
    $shown = New-Object 'System.Collections.Generic.List[object]'
    foreach ($r in ($rows | Sort-Object -Property dist)) {
        $near = $false
        foreach ($p in $shown) { if ([Math]::Abs($p.x - $r.x) -lt 20 -and [Math]::Abs($p.y - $r.y) -lt 20) { $near = $true; break } }
        if ($near) { continue }
        $shown.Add($r)
        if ($shown.Count -ge 10) { break }
    }
    foreach ($p in $shown) {
        Write-Output ("  (" + $p.x + "," + $p.y + ") " + $p.w + "x" + $p.d + " yaw=" + $p.yaw + " street=" + $p.side + " streetSides=" + $p.sides + " distCore=" + $p.dist)
    }
}