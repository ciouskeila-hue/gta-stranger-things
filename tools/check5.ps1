$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$blocked = New-Object 'bool[]' 16128
$street  = New-Object 'bool[]' 16128
$reason  = New-Object 'string[]' 16128
for ($i = 0; $i -lt 16128; $i++) { $reason[$i] = '' }
function Mark([int]$x, [int]$y, [string]$why) {
    if ($x -lt 0 -or $x -ge 168 -or $y -lt 0 -or $y -ge 96) { return }
    $ix = $y * 168 + $x
    $blocked[$ix] = $true
    if ($reason[$ix] -eq '') { $reason[$ix] = $why }
}
foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / 4); $cy = [int]([double]$r.y / 4)
    Mark $cx $cy 'road'
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $street[$cy * 168 + $cx] = $true }
}
foreach ($b in $town.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / 4); $y0 = [int][Math]::Floor([double]$b.y / 4)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / 4)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / 4)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) { Mark $x $y 'building' } }
}
foreach ($o in $world.objects) { Mark ([int][Math]::Floor([double]$o.mx / 4)) ([int][Math]::Floor([double]$o.my / 4)) 'object' }
$treeCells = 0
foreach ($f in $world.forest) {
    $tx = [int][double]$f.x; $ty = [int][double]$f.y
    if (([int]([double]$tx * 7.0 + [double]$ty * 13.0)) % 4 -ne 0) { continue }
    if ($tx -lt 0 -or $tx -ge 168 -or $ty -lt 0 -or $ty -ge 96) { continue }
    $treeCells++; Mark $tx $ty 'tree'
}
$img = [System.Drawing.Bitmap]::new('C:\Users\pc\gta-web\godot\assets\world\hawkins_world.png')
$pw = $img.Width; $ph = $img.Height
for ($r = 0; $r -lt 96; $r++) { for ($c = 0; $c -lt 168; $c++) {
    $u = [int]((($c + 0.5) / 168.0) * $pw); $v = [int]((($r + 0.5) / 96.0) * $ph)
    if ($u -ge $pw) { $u = $pw - 1 }
    if ($v -ge $ph) { $v = $ph - 1 }
    $px = $img.GetPixel($u, $v)
    if (([int]$px.B -gt 70) -and (([int]$px.B - [int]$px.G) -gt 18) -and (([int]$px.B - [int]$px.R) -gt 45)) { Mark $c $r 'water' }
} }
$img.Dispose()
Write-Output "tree cells=$treeCells"

$lots = @(
    @{ tag = 'A main_street 16x9';  x = 176; y = 128; w = 16; d = 9;  yaw = 0;   side = 'S' },
    @{ tag = 'B main_street 16x9';  x = 416; y = 264; w = 16; d = 9;  yaw = 0;   side = 'S' },
    @{ tag = 'C main_street 9x16';  x = 268; y = 296; w = 9;  d = 16; yaw = 270; side = 'W' },
    @{ tag = 'D diner 14x11';       x = 292; y = 228; w = 14; d = 11; yaw = 180; side = 'N' },
    @{ tag = 'E grocery 18x14';     x = 108; y = 220; w = 18; d = 14; yaw = 0;   side = 'S' },
    @{ tag = 'F grocery 14x18';     x = 268; y = 324; w = 14; d = 18; yaw = 270; side = 'W' },
    @{ tag = 'G arcade 6x12';       x = 424; y = 88;  w = 6;  d = 12; yaw = 90;  side = 'E' },
    @{ tag = 'H arcade 12x6';       x = 296; y = 228; w = 12; d = 6;  yaw = 180; side = 'N' },
    @{ tag = 'I police 14x12';      x = 444; y = 100; w = 14; d = 12; yaw = 180; side = 'N' },
    @{ tag = 'J police 12x14';      x = 268; y = 232; w = 12; d = 14; yaw = 270; side = 'W' },
    @{ tag = 'K police 14x12';      x = 112; y = 224; w = 14; d = 12; yaw = 0;   side = 'S' },
    @{ tag = 'L diner 14x11';       x = 172; y = 132; w = 14; d = 11; yaw = 0;   side = 'S' },
    @{ tag = 'M arcade 12x6';       x = 184; y = 132; w = 12; d = 6;  yaw = 0;   side = 'S' }
)

foreach ($L in $lots) {
    $tx = [int]($L.x / 4); $ty = [int]($L.y / 4)
    $tw = [int][Math]::Ceiling($L.w / 4); $td = [int][Math]::Ceiling($L.d / 4)
    $counts = @{}
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $ix = $y * 168 + $x
        $k = 'free'
        if ($blocked[$ix]) { $k = $reason[$ix] }
        if ($counts.ContainsKey($k)) { $counts[$k] = $counts[$k] + 1 } else { $counts[$k] = 1 }
    } }
    $front = 0; $frontTot = 0
    if ($L.side -eq 'S') { $yy = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $frontTot++; if ($street[$yy * 168 + $x]) { $front++ } } }
    if ($L.side -eq 'N') { $yy = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $frontTot++; if ($street[$yy * 168 + $x]) { $front++ } } }
    if ($L.side -eq 'E') { $xx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $frontTot++; if ($street[$y * 168 + $xx]) { $front++ } } }
    if ($L.side -eq 'W') { $xx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $frontTot++; if ($street[$y * 168 + $xx]) { $front++ } } }
    $sum = ($counts.GetEnumerator() | Sort-Object Name | ForEach-Object { $_.Key + "=" + $_.Value }) -join ' '
    Write-Output ("$($L.tag.PadRight(24)) ($($L.x),$($L.y)) yaw=$($L.yaw)  tiles: $sum   front($($L.side))=$front/$frontTot")
}