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

# connected components of free tiles (4-neighbour)
$label = New-Object 'int[]' 16128
for ($i = 0; $i -lt 16128; $i++) { $label[$i] = -1 }
$pockets = New-Object 'System.Collections.Generic.List[object]'
$stack = New-Object 'System.Collections.Generic.Stack[int]'
for ($i = 0; $i -lt 16128; $i++) {
    if ($blocked[$i] -or $label[$i] -ne -1) { continue }
    $id = $pockets.Count
    $tiles = New-Object 'System.Collections.Generic.List[int]'
    $stack.Push($i); $label[$i] = $id
    while ($stack.Count -gt 0) {
        $cur = $stack.Pop()
        $tiles.Add($cur)
        $cx = $cur % 168; $cy = [int][Math]::Floor($cur / 168)
        foreach ($d in @(@(1,0),@(-1,0),@(0,1),@(0,-1))) {
            $nx = $cx + $d[0]; $ny = $cy + $d[1]
            if ($nx -lt 0 -or $nx -ge 168 -or $ny -lt 0 -or $ny -ge 96) { continue }
            $ni = $ny * 168 + $nx
            if ($blocked[$ni] -or $label[$ni] -ne -1) { continue }
            $label[$ni] = $id; $stack.Push($ni)
        }
    }
    $pockets.Add([pscustomobject]@{ id = $id; tiles = $tiles })
}

$out = New-Object 'System.Collections.Generic.List[object]'
foreach ($p in $pockets) {
    $tiles = $p.tiles
    if ($tiles.Count -lt 4) { continue }
    $minx = 999; $maxx = -1; $miny = 999; $maxy = -1
    foreach ($t in $tiles) {
        $x = $t % 168; $y = [int][Math]::Floor($t / 168)
        if ($x -lt $minx) { $minx = $x }
        if ($x -gt $maxx) { $maxx = $x }
        if ($y -lt $miny) { $miny = $y }
        if ($y -gt $maxy) { $maxy = $y }
    }
    $bw = $maxx - $minx + 1; $bh = $maxy - $miny + 1
    # street sides of the bounding box
    $sides = ''
    $ok = $true; for ($x = $minx; $x -le $maxx; $x++) { if (-not $street[$maxy * 168 + $x + 168]) { $ok = $false; break } }; if ($ok) { $sides = $sides + 'S' }
    $ok = $true; for ($x = $minx; $x -le $maxx; $x++) { if (-not $street[($miny - 1) * 168 + $x]) { $ok = $false; break } }; if ($ok) { $sides = $sides + 'N' }
    $ok = $true; for ($y = $miny; $y -le $maxy; $y++) { if (-not $street[$y * 168 + $maxx + 1]) { $ok = $false; break } }; if ($ok) { $sides = $sides + 'E' }
    $ok = $true; for ($y = $miny; $y -le $maxy; $y++) { if (-not $street[$y * 168 + $minx - 1]) { $ok = $false; break } }; if ($ok) { $sides = $sides + 'W' }
    $cxm = ($minx + $maxx + 1) * 2.0; $cym = ($miny + $maxy + 1) * 2.0
    $dx = $cxm - 330.0; $dy = $cym - 115.0
    $out.Add([pscustomobject]@{
        id = $p.id; tiles = $tiles.Count
        x0 = $minx * 4; y0 = $miny * 4; x1 = ($maxx + 1) * 4; y1 = ($maxy + 1) * 4
        bw = $bw; bh = $bh; sides = $sides
        dist = [Math]::Round([Math]::Sqrt($dx * $dx + $dy * $dy))
    })
}
$sorted = $out | Sort-Object -Property @{Expression = { $_.tiles }; Descending = $true }
Write-Output ("pockets with >= 4 tiles: " + $out.Count)
$shown = 0
foreach ($q in $sorted) {
    if ($shown -ge 45) { break }
    Write-Output ("pocket#" + $q.id + " tiles=" + $q.tiles + " bbox=(" + $q.x0 + "," + $q.y0 + ") to (" + $q.x1 + "," + $q.y1 + ") size " + ($q.bw * 4) + " x " + ($q.bh * 4) + " m   street=" + $q.sides + "   dist=" + $q.dist)
    $shown++
}
