$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$blocked = New-Object 'bool[]' 16128
$street  = New-Object 'bool[]' 16128
foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / 4); $cy = [int]([double]$r.y / 4)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $blocked[$cy * 168 + $cx] = $true; $street[$cy * 168 + $cx] = $true }
}
foreach ($b in $town.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / 4); $y0 = [int][Math]::Floor([double]$b.y / 4)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / 4)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / 4)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $blocked[$y * 168 + $x] = $true } } }
}
foreach ($o in $world.objects) {
    $cx = [int][Math]::Floor([double]$o.mx / 4); $cy = [int][Math]::Floor([double]$o.my / 4)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $blocked[$cy * 168 + $cx] = $true }
}
foreach ($f in $world.forest) {
    $tx = [int][double]$f.x; $ty = [int][double]$f.y
    if (([int]([double]$tx * 7.0 + [double]$ty * 13.0)) % 4 -ne 0) { continue }
    if ($tx -ge 0 -and $tx -lt 168 -and $ty -ge 0 -and $ty -lt 96) { $blocked[$ty * 168 + $tx] = $true }
}
$img = [System.Drawing.Bitmap]::new('C:\Users\pc\gta-web\godot\assets\world\hawkins_world.png')
$pw = $img.Width; $ph = $img.Height
for ($r = 0; $r -lt 96; $r++) { for ($c = 0; $c -lt 168; $c++) {
    $u = [int]((($c + 0.5) / 168.0) * $pw); $v = [int]((($r + 0.5) / 96.0) * $ph)
    if ($u -ge $pw) { $u = $pw - 1 }
    if ($v -ge $ph) { $v = $ph - 1 }
    $px = $img.GetPixel($u, $v)
    if (([int]$px.B -gt 70) -and (([int]$px.B - [int]$px.G) -gt 18) -and (([int]$px.B - [int]$px.R) -gt 45)) { $blocked[$r * 168 + $c] = $true }
} }
$img.Dispose()

$runH = New-Object 'int[]' 16128
$runV = New-Object 'int[]' 16128
for ($y = 0; $y -lt 96; $y++) { $x = 0; while ($x -lt 168) { if ($street[$y * 168 + $x]) { $s = $x; while ($x -lt 168 -and $street[$y * 168 + $x]) { $x++ }; for ($k = $s; $k -lt $x; $k++) { $runH[$y * 168 + $k] = $x - $s } } else { $x++ } } }
for ($x = 0; $x -lt 168; $x++) { $y = 0; while ($y -lt 96) { if ($street[$y * 168 + $x]) { $s = $y; while ($y -lt 96 -and $street[$y * 168 + $x]) { $y++ }; for ($k = $s; $k -lt $y; $k++) { $runV[$k * 168 + $x] = $y - $s } } else { $y++ } } }

function Test-Clean([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 1 -or $ty -lt 1 -or $tx + $tw -gt 167 -or $ty + $td -gt 95) { return $false }
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) { if ($blocked[$y * 168 + $x]) { return $false } } }
    return $true
}
function FrontCover([int]$tx, [int]$ty, [int]$tw, [int]$td, [string]$side) {
    $c = 0; $t = 0
    if ($side -eq 'S') { $yy = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t++; if ($street[$yy * 168 + $x]) { $c++ } } }
    elseif ($side -eq 'N') { $yy = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t++; if ($street[$yy * 168 + $x]) { $c++ } } }
    elseif ($side -eq 'E') { $xx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t++; if ($street[$y * 168 + $xx]) { $c++ } } }
    else { $xx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t++; if ($street[$y * 168 + $xx]) { $c++ } } }
    return [double]$c / [double]$t
}

$models = @(
    @{ n = 'main_street'; w = 16; d = 9 },
    @{ n = 'diner';       w = 14; d = 11 },
    @{ n = 'grocery';     w = 18; d = 14 },
    @{ n = 'arcade';      w = 12; d = 6 },
    @{ n = 'police';      w = 14; d = 12 }
)
$all = @()
foreach ($m in $models) {
    foreach ($f in @(
        @{ yaw = 0;   side = 'S'; w = $m.w; d = $m.d },
        @{ yaw = 180; side = 'N'; w = $m.w; d = $m.d },
        @{ yaw = 90;  side = 'E'; w = $m.d; d = $m.w },
        @{ yaw = 270; side = 'W'; w = $m.d; d = $m.w })) {
        $tw = [int][Math]::Ceiling($f.w / 4); $td = [int][Math]::Ceiling($f.d / 4)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            if (-not (Test-Clean $tx $ty $tw $td)) { continue }
            if ((FrontCover $tx $ty $tw $td $f.side) -lt 1.0) { continue }
            $sides = 0
            foreach ($s in @('S','N','E','W')) { if ((FrontCover $tx $ty $tw $td $s) -ge 0.5) { $sides++ } }
            $all += [pscustomobject]@{
                model = $m.n; x = $tx * 4; y = $ty * 4; tx = $tx; ty = $ty; tw = $tw; td = $td
                w = $f.w; d = $f.d; yaw = $f.yaw; side = $f.side; sides = $sides
            }
        } }
    }
}
Write-Output ("total per-model candidate rows: " + $all.Count)

# Deduplicate spatially: keep the best (corner first, then western-most) per 16 m cell.
foreach ($m in $models) {
    $rows = $all | Where-Object { $_.model -eq $m.n }
    Write-Output ("=== " + $m.n + " : " + $rows.Count + " rows ===")
    $shown = New-Object 'System.Collections.Generic.List[object]'
    foreach ($r in ($rows | Sort-Object -Property @{Expression = { $_.sides }; Descending = $true }, @{Expression = { $_.ty }; Descending = $false }, @{Expression = { $_.tx }; Descending = $false })) {
        $near = $false
        foreach ($p in $shown) { if ([Math]::Abs($p.tx - $r.tx) -lt 4 -and [Math]::Abs($p.ty - $r.ty) -lt 4) { $near = $true; break } }
        if ($near) { continue }
        $shown.Add($r)
    }
    foreach ($p in $shown) {
        Write-Output ("  (" + $p.x + "," + $p.y + ") " + $p.w + "x" + $p.d + " yaw=" + $p.yaw + " front=" + $p.side + " sides=" + $p.sides + " tiles x" + $p.tx + ".." + ($p.tx + $p.tw - 1) + " y" + $p.ty + ".." + ($p.ty + $p.td - 1))
    }
}