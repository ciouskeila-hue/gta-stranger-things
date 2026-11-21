$ErrorActionPreference = 'Stop'
$COLS = 168; $ROWS = 96; $TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json

$road = New-Object 'bool[]' 16128
$kind = New-Object 'string[]' 16128
foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / $TILE); $cy = [int]([double]$r.y / $TILE)
    if ($cx -ge 0 -and $cx -lt $COLS -and $cy -ge 0 -and $cy -lt $ROWS) {
        $ix = $cy * 168 + $cx
        $road[$ix] = $true
        $kind[$ix] = [string]$r.c
    }
}

"=== columns with most road cells (x, count of 96) ==="
$colList = New-Object 'System.Collections.Generic.List[object]'
for ($x = 0; $x -lt 168; $x++) {
    $n = 0
    for ($y = 0; $y -lt 96; $y++) { if ($road[$y * 168 + $x]) { $n = $n + 1 } }
    $colList.Add([pscustomobject]@{ x = ($x * 4); n = $n })
}
$colList | Sort-Object -Property n -Descending | Select-Object -First 20 | ForEach-Object {
    "  x=" + $_.x + " n=" + $_.n
}

"=== rows with most road cells (y, count of 168) ==="
$rowList = New-Object 'System.Collections.Generic.List[object]'
for ($y = 0; $y -lt 96; $y++) {
    $n = 0
    for ($x = 0; $x -lt 168; $x++) { if ($road[$y * 168 + $x]) { $n = $n + 1 } }
    $rowList.Add([pscustomobject]@{ y = ($y * 4); n = $n })
}
$rowList | Sort-Object -Property n -Descending | Select-Object -First 20 | ForEach-Object {
    "  y=" + $_.y + " n=" + $_.n
}

"=== road kind, downtown x=220..480 y=20..180 ==="
"legend: road=#  roadmark=m  pave=p  empty=."
for ($y = 20; $y -lt 180; $y = $y + 4) {
    $line = ""
    for ($x = 220; $x -lt 480; $x = $x + 4) {
        $ix = [int]($y / 4) * 168 + [int]($x / 4)
        $k = $kind[$ix]
        $ch = '.'
        if ($k -eq 'road') { $ch = '#' }
        elseif ($k -eq 'roadmark') { $ch = 'm' }
        elseif ($k -eq 'pave') { $ch = 'p' }
        $line = $line + $ch
    }
    Write-Output (([string]$y).PadLeft(3) + " " + $line)
}