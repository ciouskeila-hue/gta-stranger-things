$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$blocked = New-Object 'bool[]' 16128
$road    = New-Object 'bool[]' 16128
$roadmark = New-Object 'bool[]' 16128
$pave    = New-Object 'bool[]' 16128

foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) {
        $ix = $cy * 168 + $cx
        $k = [string]$r.c
        if ($k -eq 'road') { $road[$ix] = $true }
        elseif ($k -eq 'roadmark') { $roadmark[$ix] = $true }
        elseif ($k -eq 'pave') { $pave[$ix] = $true }
    }
}
foreach ($b in $world.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $blocked[$y * 168 + $x] = $true } } }
}
$townBlocked = New-Object 'bool[]' 16128
foreach ($b in $town.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / $TILE); $y0 = [int][Math]::Floor([double]$b.y / $TILE)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / $TILE)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / $TILE)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $townBlocked[$y * 168 + $x] = $true } } }
}

"legend: T town bldg  P world3d parcel  R road  M roadmark  s sidewalk  . free"
"       x axis in metres (4 m cells)"
for ($y = 0; $y -lt 96; $y++) {
    $line = ""
    for ($x = 0; $x -lt 168; $x++) {
        $ix = $y * 168 + $x
        if ($townBlocked[$ix]) { $line = $line + 'T' }
        elseif ($blocked[$ix]) { $line = $line + 'P' }
        elseif ($road[$ix]) { $line = $line + 'R' }
        elseif ($roadmark[$ix]) { $line = $line + 'M' }
        elseif ($pave[$ix]) { $line = $line + 's' }
        else { $line = $line + '.' }
    }
    Write-Output (([string]($y * 4)).PadLeft(3) + " " + $line)
}
$hdr = "    "
for ($x = 0; $x -lt 168; $x++) { $hdr = $hdr + [string]([int]($x * 4 / 100)) }
Write-Output $hdr