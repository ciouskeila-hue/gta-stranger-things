$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$hard   = New-Object 'bool[]' 16128
$street = New-Object 'bool[]' 16128
$forest = New-Object 'bool[]' 16128
$water  = New-Object 'bool[]' 16128
$block  = New-Object 'bool[]' 16128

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
    $isBlock = ([string]$b.style -eq 'block')
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) {
            $hard[$y * 168 + $x] = $true
            if ($isBlock) { $block[$y * 168 + $x] = $true }
        } } }
}
foreach ($f in $world.forest) {
    $cx = [int][Math]::Floor([double]$f.x); $cy = [int][Math]::Floor([double]$f.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $forest[$cy * 168 + $cx] = $true }
}
foreach ($c in $world.water) {
    $cx = [int][Math]::Floor([double]$c.x); $cy = [int][Math]::Floor([double]$c.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $water[$cy * 168 + $cx] = $true }
}

"legend: C commercial(block) b house  # road  f forest  ~ water  . free"
$hdr = "     "
for ($x = 0; $x -lt 168; $x++) {
    if (($x % 10) -eq 0) { $hdr = $hdr + ([string]([int](($x * 4)))).PadLeft(3) } else { }
}
"      x=0 ...... metres ......  (one char per 4 m, header marks every 40 m)"
$hdr2 = "     "
for ($x = 0; $x -lt 168; $x++) {
    if (($x % 10) -eq 0) { $hdr2 = $hdr2 + '|' } else { $hdr2 = $hdr2 + ' ' }
}
Write-Output $hdr2
for ($y = 0; $y -lt 96; $y++) {
    $line = (([string]($y * 4)).PadLeft(4)) + " "
    for ($x = 0; $x -lt 168; $x++) {
        $ix = $y * 168 + $x
        $ch = '.'
        if ($street[$ix]) { $ch = '#' }
        elseif ($water[$ix]) { $ch = '~' }
        elseif ($block[$ix]) { $ch = 'C' }
        elseif ($hard[$ix]) { $ch = 'b' }
        elseif ($forest[$ix]) { $ch = 'f' }
        $line = $line + $ch
    }
    Write-Output $line
}