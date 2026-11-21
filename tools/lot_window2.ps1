param(
    [int]$WX0 = 240, [int]$WY0 = 0, [int]$WX1 = 348, [int]$WY1 = 84
)
$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$hard = New-Object 'string[]' 16128
$forest = New-Object 'bool[]' 16128
$water = New-Object 'bool[]' 16128
for ($i = 0; $i -lt 16128; $i++) { $hard[$i] = '' }

foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) {
        $ix = $cy * 168 + $cx
        $kind = [string]$r.c
        # 'road' outranks roadmark outranks pave
        if ($kind -eq 'road') { $hard[$ix] = '#' }
        elseif ($kind -eq 'roadmark') { if ($hard[$ix] -ne '#') { $hard[$ix] = '=' } }
        else { if ($hard[$ix] -eq '') { $hard[$ix] = ':' } }
    }
}
foreach ($b in $town.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $hard[$y * 168 + $x] = 'B' } } }
}
foreach ($f in $world.forest) {
    $cx = [int][Math]::Floor([double]$f.x); $cy = [int][Math]::Floor([double]$f.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $forest[$cy * 168 + $cx] = $true }
}
foreach ($c in $world.water) {
    $cx = [int][Math]::Floor([double]$c.x); $cy = [int][Math]::Floor([double]$c.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $water[$cy * 168 + $cx] = $true }
}

$tx0 = [int]($WX0 / 4); $tx1 = [int]($WX1 / 4)
$ty0 = [int]($WY0 / 4); $ty1 = [int]($WY1 / 4)

"legend: B building  # road  = roadmark  : pave/sidewalk  f forest  ~ water  . free"
$hdr = '     '
for ($x = $tx0; $x -lt $tx1; $x++) {
    if (($x % 5) -eq 0) { $hdr = $hdr + ([string]($x * 4)).PadLeft(4) } else { $hdr = $hdr + '    ' }
}
Write-Output $hdr
$rul = '     '
for ($x = $tx0; $x -lt $tx1; $x++) { if (($x % 5) -eq 0) { $rul = $rul + '+' } else { $rul = $rul + '-' } }
Write-Output $rul
for ($y = $ty0; $y -lt $ty1; $y++) {
    $line = ([string]($y * 4)).PadLeft(4) + ' '
    for ($x = $tx0; $x -lt $tx1; $x++) {
        $ix = $y * 168 + $x
        $ch = '.'
        if ($hard[$ix] -ne '') { $ch = $hard[$ix] }
        elseif ($water[$ix]) { $ch = '~' }
        elseif ($forest[$ix]) { $ch = 'f' }
        $line = $line + $ch
    }
    Write-Output $line
}