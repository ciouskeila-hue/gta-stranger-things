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
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) { Mark $x $y 'bldg' } }
}
foreach ($o in $world.objects) { Mark ([int][Math]::Floor([double]$o.mx / 4)) ([int][Math]::Floor([double]$o.my / 4)) 'obj' }
foreach ($f in $world.forest) {
    $tx = [int][double]$f.x; $ty = [int][double]$f.v
    $tx = [int][double]$f.x; $ty = [int][double]$f.y
    if (([int]([double]$tx * 7.0 + [double]$ty * 13.0)) % 4 -ne 0) { continue }
    Mark $tx $ty 'tree'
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

$sideOf = @{ 0 = 'S'; 180 = 'N'; 90 = 'E'; 270 = 'W' }
$lots = @(
    @{ tag = 'MAIN';    model = 'shop_main_street.glb';      x = 172; y = 128; w = 16; d = 9;  yaw = 0 },
    @{ tag = 'GROCERY'; model = 'shop_grocery.glb';          x = 108; y = 220; w = 18; d = 14; yaw = 0 },
    @{ tag = 'POLICE';  model = 'public_police_station.glb'; x = 416; y = 264; w = 14; d = 12; yaw = 0 },
    @{ tag = 'DINER';   model = 'shop_corner_diner.glb';     x = 280; y = 228; w = 14; d = 11; yaw = 180 },
    @{ tag = 'ARCADE';  model = 'shop_arcade.glb';           x = 224; y = 52;  w = 6;  d = 12; yaw = 90 }
)
$boxes = @()
foreach ($L in $lots) {
    $tx = [int]($L.x / 4); $ty = [int]($L.y / 4)
    $tw = [int][Math]::Ceiling($L.w / 4); $td = [int][Math]::Ceiling($L.d / 4)
    $side = $sideOf[$L.yaw]

    $counts = @{}
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $k = 'free'
        if ($blocked[$y * 168 + $x]) { $k = $reason[$y * 168 + $x] }
        if ($counts.ContainsKey($k)) { $counts[$k] = $counts[$k] + 1 } else { $counts[$k] = 1 }
    } }
    $front = 0; $tot = 0; $kinds = ''
    if ($side -eq 'S') { $yy = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $tot++; if ($street[$yy * 168 + $x]) { $front++; $kinds = $kinds + '#' } else { $kinds = $kinds + '.' } } }
    if ($side -eq 'N') { $yy = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $tot++; if ($street[$yy * 168 + $x]) { $front++; $kinds = $kinds + '#' } else { $kinds = $kinds + '.' } } }
    if ($side -eq 'E') { $xx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $tot++; if ($street[$y * 168 + $xx]) { $front++; $kinds = $kinds + '#' } else { $kinds = $kinds + '.' } } }
    if ($side -eq 'W') { $xx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $tot++; if ($street[$y * 168 + $xx]) { $front++; $kinds = $kinds + '#' } else { $kinds = $kinds + '.' } } }

    $sum = ($counts.GetEnumerator() | Sort-Object Name | ForEach-Object { $_.Key + "=" + $_.Value }) -join ' '
    Write-Output "=== $($L.tag)  $($L.model)  ($($L.x),$($L.y))  $($L.w)x$($L.d)  yaw=$($L.yaw) front=$side ==="
    Write-Output "  tiles x$tx..$($tx+$tw-1) y$ty..$($ty+$td-1)   contents: $sum   frontage $front/$tot [$kinds]"
    for ($y = $ty - 1; $y -le ($ty + $td); $y++) {
        $row = ''
        for ($x = $tx - 1; $x -le ($tx + $tw); $x++) {
            $inside = ($y -ge $ty -and $y -lt ($ty + $td) -and $x -ge $tx -and $x -lt ($tx + $tw))
            $k = 'free'
            if ($blocked[$y * 168 + $x]) { $k = $reason[$y * 168 + $x] }
            if ($street[$y * 168 + $x]) { $k = 'ROAD' }
            if ($inside) {
                $row = $row + '['
                if ($k -eq 'ROAD') { $row = $row + '#' }
                elseif ($k -eq 'bldg') { $row = $row + 'B' }
                elseif ($k -eq 'tree') { $row = $row + 'T' }
                elseif ($k -eq 'obj') { $row = $row + 'O' }
                elseif ($k -eq 'water') { $row = $row + 'W' }
                else { $row = $row + '.' }
                $row = $row + ']'
            } else {
                if ($k -eq 'ROAD') { $row = $row + ' # ' }
                elseif ($k -eq 'bldg') { $row = $row + ' B ' }
                elseif ($k -eq 'tree') { $row = $row + ' T ' }
                elseif ($k -eq 'obj') { $row = $row + ' O ' }
                elseif ($k -eq 'water') { $row = $row + ' W ' }
                else { $row = $row + ' . ' }
            }
        }
        Write-Output ("  y=" + ($y * 4) + " " + $row)
    }
    $boxes += [pscustomobject]@{ tag = $L.tag; x0 = $L.x; y0 = $L.y; x1 = $L.x + $L.w; y1 = $L.y + $L.d }
}

Write-Output ""
Write-Output "=== pairwise overlap between the five (metres) ==="
for ($i = 0; $i -lt $boxes.Count; $i++) {
    for ($j = $i + 1; $j -lt $boxes.Count; $j++) {
        $a = $boxes[$i]; $b = $boxes[$j]
        $ox = [Math]::Min($a.x1, $b.x1) - [Math]::Max($a.x0, $b.x0)
        $oy = [Math]::Min($a.y1, $b.y1) - [Math]::Max($a.y0, $b.y0)
        $gapX = [Math]::Max(0, [Math]::Max($a.x0, $b.x0) - [Math]::Min($a.x1, $b.x1))
        $gapY = [Math]::Max(0, [Math]::Max($a.y0, $b.y0) - [Math]::Min($a.y1, $b.y1))
        if ($ox -gt 0 -and $oy -gt 0) {
            Write-Output ("  OVERLAP $($a.tag) <-> $($b.tag)  " + $ox + " x " + $oy + " m")
        } else {
            Write-Output ("  ok      $($a.tag) <-> $($b.tag)  gap " + [Math]::Round([Math]::Sqrt($gapX * $gapX + $gapY * $gapY), 1) + " m")
        }
    }
}