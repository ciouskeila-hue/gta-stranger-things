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

# Run length of contiguous street tiles along each row / column, per tile.
$runH = New-Object 'int[]' 16128
$runV = New-Object 'int[]' 16128
for ($y = 0; $y -lt 96; $y++) {
    $x = 0
    while ($x -lt 168) {
        if ($street[$y * 168 + $x]) {
            $s = $x
            while ($x -lt 168 -and $street[$y * 168 + $x]) { $x++ }
            $len = $x - $s
            for ($k = $s; $k -lt $x; $k++) { $runH[$y * 168 + $k] = $len }
        } else { $x++ }
    }
}
for ($x = 0; $x -lt 168; $x++) {
    $y = 0
    while ($y -lt 96) {
        if ($street[$y * 168 + $x]) {
            $s = $y
            while ($y -lt 96 -and $street[$y * 168 + $x]) { $y++ }
            $len = $y - $s
            for ($k = $s; $k -lt $y; $k++) { $runV[$k * 168 + $x] = $len }
        } else { $y++ }
    }
}

"=== longest street runs (tiles) ==="
$topH = @{}
for ($y = 0; $y -lt 96; $y++) { for ($x = 0; $x -lt 168; $x++) {
    $l = $runH[$y * 168 + $x]; if ($l -ge 20) { $topH["row $($y*4) len $($l*4)m"] = $true } } }
$topV = @{}
for ($x = 0; $x -lt 168; $x++) { for ($y = 0; $y -lt 96; $y++) {
    $l = $runV[$y * 168 + $x]; if ($l -ge 20) { $topV["col $($x*4) len $($l*4)m"] = $true } } }
"horizontal corridors:"
$topH.Keys | Sort-Object | ForEach-Object { $_ }
"vertical corridors:"
$topV.Keys | Sort-Object | ForEach-Object { $_ }