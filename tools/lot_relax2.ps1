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
foreach ($f in $world.forest) {
    $cx = [int][double]$f.x; $cy = [int][double]$f.y
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $blocked[$cy * 168 + $cx] = $true }
}
foreach ($o in $world.objects) {
    $cx = [int][Math]::Floor([double]$o.mx / 4); $cy = [int][Math]::Floor([double]$o.my / 4)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $blocked[$cy * 168 + $cx] = $true }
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

function Test-Clean([int]$tx, [int]$ty, [int]$tw, [int]$td) {
    if ($tx -lt 0 -or $ty -lt 0 -or $tx + $tw -gt 168 -or $ty + $td -gt 96) { return $false }
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) { if ($blocked[$y * 168 + $x]) { return $false } } }
    return $true
}
function StreetTile([int]$x, [int]$y) {
    if ($x -lt 0 -or $x -ge 168 -or $y -lt 0 -or $y -ge 96) { return $false }
    return $street[$y * 168 + $x]
}
# The full footprint width must have street on the front side, one tile deep.
function Front-Cover([double]$x0, [double]$y0, [double]$w, [double]$d, [string]$side) {
    $c = 0; $t = 0
    if ($side -eq 'S') { $ty = [int][Math]::Floor(($y0 + $d) / 4); $x = [Math]::Floor($x0 / 4); while ($x * 4 -lt $x0 + $w) { $t++; if (StreetTile ([int]$x) $ty) { $c++ }; $x = $x + 1 } }
    elseif ($side -eq 'N') { $ty = [int][Math]::Floor(($y0 - 0.001) / 4); $x = [Math]::Floor($x0 / 4); while ($x * 4 -lt $x0 + $w) { $t++; if (StreetTile ([int]$x) $ty) { $c++ }; $x = $x + 1 } }
    elseif ($side -eq 'E') { $tx = [int][Math]::Floor(($x0 + $w) / 4); $y = [Math]::Floor($y0 / 4); while ($y * 4 -lt $y0 + $d) { $t++; if (StreetTile $tx ([int]$y)) { $c++ }; $y = $y + 1 } }
    else { $tx = [int][Math]::Floor(($x0 - 0.001) / 4); $y = [Math]::Floor($y0 / 4); while ($y * 4 -lt $y0 + $d) { $t++; if (StreetTile $tx ([int]$y)) { $c++ }; $y = $y + 1 } }
    if ($t -eq 0) { return 0.0 }
    return [double]$c / [double]$t
}

$models = @(
    @{ n = 'main_street'; w = 16; d = 9 },
    @{ n = 'diner';       w = 14; d = 11 },
    @{ n = 'grocery';     w = 18; d = 14 },
    @{ n = 'arcade';      w = 12; d = 6 },
    @{ n = 'police';      w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " ===")
    $rows = New-Object 'System.Collections.Generic.List[object]'
    foreach ($f in @(
        @{ yaw = 0;   side = 'S'; w = $m.w; d = $m.d },
        @{ yaw = 180; side = 'N'; w = $m.w; d = $m.d },
        @{ yaw = 90;  side = 'E'; w = $m.d; d = $m.w },
        @{ yaw = 270; side = 'W'; w = $m.d; d = $m.w })) {
        $tw = [int][Math]::Ceiling($f.w / 4); $td = [int][Math]::Ceiling($f.d / 4)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            if (-not (Test-Clean $tx $ty $tw $td)) { continue }
            # slide the exact rect inside its clean tile band, flush against the front street
            $maxSy = $td * 4 - $f.d
            $maxSx = $tw * 4 - $f.w
            foreach ($sy in @(0, $maxSy)) {
                foreach ($sx in @(0, [int]($maxSx / 2), $maxSx)) {
                    if ($sx -lt 0) { $sx = 0 }
                    $x0 = $tx * 4 + $sx; $y0 = $ty * 4 + $sy
                    # flush the storefront to the band edge nearest its street
                    if ($f.side -eq 'S') { $y0 = ($ty + $td) * 4 - $f.d }
                    if ($f.side -eq 'N') { $y0 = $ty * 4 }
                    if ($f.side -eq 'E') { $x0 = ($tx + $tw) * 4 - $f.w }
                    if ($f.side -eq 'W') { $x0 = $tx * 4 }
                    if ((Front-Cover $x0 $y0 $f.w $f.d $f.side) -lt 1.0) { continue }
                    $mx = $x0 + $f.w * 0.5; $my = $y0 + $f.d * 0.5
                    $dx = $mx - 330.0; $dy = $my - 115.0
                    $rows.Add([pscustomobject]@{ x = [int]$x0; y = [int]$y0; w = $f.w; d = $f.d; yaw = $f.yaw; side = $f.side; dist = [Math]::Round([Math]::Sqrt($dx * $dx + $dy * $dy)) })
                }
            }
        } }
    }
    Write-Output ("  candidates=" + $rows.Count)
    $shown = New-Object 'System.Collections.Generic.List[object]'
    foreach ($r in ($rows | Sort-Object -Property dist)) {
        $near = $false
        foreach ($p in $shown) { if ([Math]::Abs($p.x - $r.x) -lt 16 -and [Math]::Abs($p.y - $r.y) -lt 16) { $near = $true; break } }
        if ($near) { continue }
        $shown.Add($r)
        if ($shown.Count -ge 8) { break }
    }
    foreach ($p in $shown) {
        Write-Output ("  (" + $p.x + "," + $p.y + ") " + $p.w + "x" + $p.d + " yaw=" + $p.yaw + " front=" + $p.side + " distCore=" + $p.dist)
    }
}