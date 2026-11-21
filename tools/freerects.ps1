$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$N = 16128
$blocked = New-Object 'bool[]' $N   # building / parcel / forest: not buildable
$street  = New-Object 'bool[]' $N   # any road cell: frontage + not buildable

foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $street[$cy * 168 + $cx] = $true }
}
foreach ($b in ($world.buildings + $town.buildings)) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $blocked[$y * 168 + $x] = $true } } }
}
foreach ($f in $world.forest) {
    $cx = [int][Math]::Floor([double]$f.x); $cy = [int][Math]::Floor([double]$f.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $blocked[$cy * 168 + $cx] = $true }
}
foreach ($c in $world.water) {
    $cx = [int][Math]::Floor([double]$c.x); $cy = [int][Math]::Floor([double]$c.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $blocked[$cy * 168 + $cx] = $true }
}

# Largest all-free axis-aligned rectangles (heights of free cells), min 3x2 tiles.
$h = New-Object 'int[]' 16128
$rects = New-Object 'System.Collections.Generic.List[object]'
for ($y = 0; $y -lt 96; $y++) {
    for ($x = 0; $x -lt 168; $x++) {
        $ix = $y * 168 + $x
        $isFree = (-not $blocked[$ix]) -and (-not $street[$ix])
        if ($isFree) {
            if ($y -eq 0) { $h[$ix] = 1 } else { $h[$ix] = $h[($y - 1) * 168 + $x] + 1 }
        } else { $h[$ix] = 0 }
    }
    # maximal rectangle in histogram for this row
    $stack = New-Object 'System.Collections.Generic.Stack[int]'
    for ($x = 0; $x -le 168; $x++) {
        $cur = if ($x -eq 168) { 0 } else { $h[$y * 168 + $x] }
        while ($stack.Count -gt 0 -and $h[$y * 168 + $stack.Peek()] -ge $cur) {
            $top = $stack.Pop()
            $ht = $h[$y * 168 + $top]
            $left = if ($stack.Count -gt 0) { $stack.Peek() + 1 } else { 0 }
            $wd = $x - $left
            if ($ht -ge 2 -and $wd -ge 2) {
                $area = $ht * $wd
                $tx = $left; $ty = $y - $ht + 1
                $mx = ($tx + $wd / 2.0) * $TILE
                $my = ($ty + $ht / 2.0) * $TILE
                $dist = [Math]::Sqrt([Math]::Pow($mx - 340, 2) + [Math]::Pow($my - 130, 2))
                $rects.Add([pscustomobject]@{
                    tx = $tx; ty = $ty; w = $wd; d = $ht; area = $area
                    mx = $mx; my = $my; dist = $dist
                })
            }
        }
        $stack.Push($x)
    }
}

"=== largest free rectangles (tiles, then metres), top 40 by area ==="
$rects | Sort-Object -Property area -Descending | Select-Object -First 40 | ForEach-Object {
    "  tiles=({0},{1}) {2}x{3} = {4}  world origin=({5},{6}) size={7}x{8} m  dist={9}" -f `
        $_.tx, $_.ty, $_.w, $_.d, $_.area, ($_.tx * 4), ($_.ty * 4), ($_.w * 4), ($_.d * 4), [int]$_.dist
}