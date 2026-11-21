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

# Frontage at the TILE level, but the footprint is inset: a model may touch the
# street tile boundary while occupying less than the whole tile in depth.
$models = @(
    @{ n = 'main_street'; w = 16; d = 9 },
    @{ n = 'diner';       w = 14; d = 11 },
    @{ n = 'grocery';     w = 18; d = 14 },
    @{ n = 'arcade';      w = 12; d = 6 },
    @{ n = 'police';      w = 14; d = 12 }
)

foreach ($m in $models) {
    Write-Output ("=== " + $m.n + " (exact metres, street tile fully clear, rect must not enter any blocked tile) ===")
    $rows = New-Object 'System.Collections.Generic.List[object]'
    foreach ($f in @(
        @{ yaw = 0;   side = 'S'; w = $m.w; d = $m.d },
        @{ yaw = 180; side = 'N'; w = $m.w; d = $m.d },
        @{ yaw = 90;  side = 'E'; w = $m.d; d = $m.w },
        @{ yaw = 270; side = 'W'; w = $m.d; d = $m.w })) {
        # depth in tiles must cover the model depth exactly; slide within the tile band
        $tw = [int][Math]::Ceiling($f.w / 4); $td = [int][Math]::Ceiling($f.d / 4)
        for ($ty = 1; $ty -lt (95 - $td); $ty++) { for ($tx = 1; $tx -lt (167 - $tw); $tx++) {
            if (-not (Test-Clean $tx $ty $tw $td)) { continue }
            # the model must leave the street tile adjacent: try every 1 m slide inside the band
            for ($sy = 0; $sy -le ($td * 4 - $f.d); $sy += 1) {
                $y0 = $ty * 4 + $sy
                $yFront = $y0 + $f.d
                if ($f.side -eq 'S') { $need = $yFront; if ($need -gt ($ty + $td) * 4) { continue } }
                if ($f.side -eq 'N') { if ($y0 -lt $ty * 4) { continue } }
                # horizontal slide too
                for ($sx = 0; $sx -le ($tw * 4 - $f.w); $sx += 2) {
                    $x0 = $tx * 4 + $sx
                    $mx = $x0 + $f.w * 0.5; $my = $y0 + $f.d * 0.5
                    $dx = $mx - 330.0; $dy = $my - 115.0
                    $rows.Add([pscustomobject]@{ x = $x0; y = $y0; w = $f.w; d = $f.d; yaw = $f.yaw; side = $f.side; dist = [Math]::Round([Math]::Sqrt($dx * $dx + $dy * $dy)) })
                }
            }
        } }
    }
    Write-Output ("  candidates=" + $rows.Count)
    $shown = New-Object 'System.Collections.Generic.List[object]'
    foreach ($r in ($rows | Sort-Object -Property dist)) {
        $near = $false
        foreach ($p in $shown) { if ([Math]::Abs($p.x - $r.x) -lt 12 -and [Math]::Abs($p.y - $r.y) -lt 12) { $near = $true; break } }
        if ($near) { continue }
        $shown.Add($r)
        if ($shown.Count -ge 6) { break }
    }
    foreach ($p in $shown) {
        Write-Output ("  (" + $p.x + "," + $p.y + ") " + $p.w + "x" + $p.d + " yaw=" + $p.yaw + " front=" + $p.side + " distCore=" + $p.dist)
    }
}