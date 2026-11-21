$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$builder = New-Object 'string[]' 16128
$forest  = New-Object 'bool[]' 16128
$water   = New-Object 'bool[]' 16128
for ($i = 0; $i -lt 16128; $i++) { $builder[$i] = '' }

# roads, in metres -> tile
foreach ($r in $world.roads) {
    $cx = [int]([double]$r.x / 4); $cy = [int]([double]$r.y / 4)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) {
        $ix = $cy * 168 + $cx
        $builder[$ix] = [string]$r.c
    }
}
foreach ($b in $town.buildings) {
    $x0 = [int][Math]::Floor([double]$b.x / 4); $y0 = [int][Math]::Floor([double]$b.y / 4)
    $x1 = [int][Math]::Floor(([double]$b.x + [double]$b.w - 0.001) / 4)
    $y1 = [int][Math]::Floor(([double]$b.y + [double]$b.d - 0.001) / 4)
    for ($y = $y0; $y -le $y1; $y++) { for ($x = $x0; $x -le $x1; $x++) {
        if ($x -ge 0 -and $x -lt 168 -and $y -ge 0 -and $y -lt 96) { $builder[$y * 168 + $x] = 'BUILDING' } } }
}
# forest: TILE indices (verified: 0..167 x 0..95)
foreach ($f in $world.forest) {
    $cx = [int]([double]$f.x); $cy = [int]([double]$f.y)
    if ($cx -ge 0 -and $cx -lt 168 -and $cy -ge 0 -and $cy -lt 96) { $forest[$cy * 168 + $cx] = $true }
}
# water: sampled from the atlas, exactly as world_builder._build_water
$img = [System.Drawing.Bitmap]::new('C:\Users\pc\gta-web\godot\assets\world\hawkins_world.png')
$pw = $img.Width; $ph = $img.Height
for ($r = 0; $r -lt 96; $r++) { for ($c = 0; $c -lt 168; $c++) {
    $u = [int]((($c + 0.5) / 168.0) * $pw); $v = [int]((($r + 0.5) / 96.0) * $ph)
    if ($u -ge $pw) { $u = $pw - 1 }
    if ($v -ge $ph) { $v = $ph - 1 }
    $px = $img.GetPixel($u, $v)
    if (([int]$px.B -gt 70) -and (([int]$px.B - [int]$px.G) -gt 18) -and (([int]$px.B - [int]$px.R) -gt 45)) { $water[$r * 168 + $c] = $true }
} }
$img.Dispose()

function Cell([int]$x, [int]$y) {
    if ($x -lt 0 -or $x -ge 168 -or $y -lt 0 -or $y -ge 96) { return 'OOB' }
    $ix = $y * 168 + $x
    if ($builder[$ix] -ne '') { return $builder[$ix] }
    if ($water[$ix]) { return 'water' }
    if ($forest[$ix]) { return 'forest' }
    return 'free'
}

$lots = @(
    @{ tag = 'MAIN';    x = 328; y = 192; w = 9;  d = 16; yaw = 270; model = 'shop_main_street.glb' },
    @{ tag = 'DINER';   x = 200; y = 356; w = 14; d = 11; yaw = 0;   model = 'shop_corner_diner.glb' },
    @{ tag = 'GROCERY'; x = 268; y = 300; w = 14; d = 18; yaw = 270; model = 'shop_grocery.glb' },
    @{ tag = 'ARCADE';  x = 276; y = 48;  w = 12; d = 6;  yaw = 0;   model = 'shop_arcade.glb' },
    @{ tag = 'POLICE-A'; x = 112; y = 224; w = 14; d = 12; yaw = 0;  model = 'public_police_station.glb' },
    @{ tag = 'POLICE-B'; x = 268; y = 320; w = 12; d = 14; yaw = 270; model = 'public_police_station.glb' },
    @{ tag = 'POLICE-C'; x = 204; y = 340; w = 12; d = 14; yaw = 90; model = 'public_police_station.glb' }
)

foreach ($L in $lots) {
    $tx = [int]($L.x / 4); $ty = [int]($L.y / 4)
    $tw = [int][Math]::Ceiling($L.w / 4); $td = [int][Math]::Ceiling($L.d / 4)
    $side = 'S'; if ($L.yaw -eq 180) { $side = 'N' } elseif ($L.yaw -eq 90) { $side = 'E' } elseif ($L.yaw -eq 270) { $side = 'W' }

    $counts = @{}
    $bad = 0
    for ($y = $ty; $y -lt ($ty + $td); $y++) { for ($x = $tx; $x -lt ($tx + $tw); $x++) {
        $c = Cell $x $y
        if ($counts.ContainsKey($c)) { $counts[$c] = $counts[$c] + 1 } else { $counts[$c] = 1 }
        if ($c -ne 'free') { $bad++ }
    } }

    $frontTotal = 0; $frontStreet = 0; $kinds = @{}
    if ($side -eq 'S') { $ly = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $frontTotal++; $c = Cell $x $ly; if ($c -eq 'road' -or $c -eq 'roadmark' -or $c -eq 'pave') { $frontStreet++ }; if ($kinds.ContainsKey($c)) { $kinds[$c] = $kinds[$c] + 1 } else { $kinds[$c] = 1 } } }
    if ($side -eq 'N') { $ly = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $frontTotal++; $c = Cell $x $ly; if ($c -eq 'road' -or $c -eq 'roadmark' -or $c -eq 'pave') { $frontStreet++ }; if ($kinds.ContainsKey($c)) { $kinds[$c] = $kinds[$c] + 1 } else { $kinds[$c] = 1 } } }
    if ($side -eq 'E') { $lx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $frontTotal++; $c = Cell $lx $y; if ($c -eq 'road' -or $c -eq 'roadmark' -or $c -eq 'pave') { $frontStreet++ }; if ($kinds.ContainsKey($c)) { $kinds[$c] = $kinds[$c] + 1 } else { $kinds[$c] = 1 } } }
    if ($side -eq 'W') { $lx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $frontTotal++; $c = Cell $lx $y; if ($c -eq 'road' -or $c -eq 'roadmark' -or $c -eq 'pave') { $frontStreet++ }; if ($kinds.ContainsKey($c)) { $kinds[$c] = $kinds[$c] + 1 } else { $kinds[$c] = 1 } } }

    $other = @()
    foreach ($s in @('S', 'N', 'E', 'W')) {
        if ($s -eq $side) { continue }
        $c2 = 0; $t2 = 0
        if ($s -eq 'S') { $ly = $ty + $td; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t2++; $cc = Cell $x $ly; if ($cc -eq 'road' -or $cc -eq 'roadmark' -or $cc -eq 'pave') { $c2++ } } }
        if ($s -eq 'N') { $ly = $ty - 1; for ($x = $tx; $x -lt ($tx + $tw); $x++) { $t2++; $cc = Cell $x $ly; if ($cc -eq 'road' -or $cc -eq 'roadmark' -or $cc -eq 'pave') { $c2++ } } }
        if ($s -eq 'E') { $lx = $tx + $tw; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t2++; $cc = Cell $lx $y; if ($cc -eq 'road' -or $cc -eq 'roadmark' -or $cc -eq 'pave') { $c2++ } } }
        if ($s -eq 'W') { $lx = $tx - 1; for ($y = $ty; $y -lt ($ty + $td); $y++) { $t2++; $cc = Cell $lx $y; if ($cc -eq 'road' -or $cc -eq 'roadmark' -or $cc -eq 'pave') { $c2++ } } }
        if ($c2 -gt 0) { $other += "$s $c2/$t2" }
    }

    Write-Output "=== $($L.tag)  $($L.model)  origin=($($L.x),$($L.y))  w=$($L.w) d=$($L.d)  yaw=$($L.yaw)  front=$side ==="
    $summary = ($counts.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ' '
    Write-Output "  tiles: $summary"
    Write-Output "  grid x=$tx..$($tx+$tw-1) y=$ty..$($ty+$td-1)"
    for ($y = $ty - 1; $y -le ($ty + $td); $y++) {
        $row = ''
        for ($x = $tx - 1; $x -le ($tx + $tw); $x++) {
            $c = Cell $x $y
            if ($y -ge $ty -and $y -lt ($ty + $td) -and $x -ge $tx -and $x -lt ($tx + $tw)) {
                if ($c -eq 'free') { $row = $row + '[' + '.' + ']' }
                elseif ($c -eq 'forest') { $row = $row + '[F]' }
                elseif ($c -eq 'water') { $row = $row + '[W]' }
                elseif ($c -eq 'BUILDING') { $row = $row + '[B]' }
                else { $row = $row + '[' + $c.Substring(0,1) + ']' }
            } else {
                if ($c -eq 'road') { $row = $row + ' R ' }
                elseif ($c -eq 'roadmark') { $row = $row + ' = ' }
                elseif ($c -eq 'pave') { $row = $row + ' p ' }
                elseif ($c -eq 'forest') { $row = $row + ' f ' }
                elseif ($c -eq 'water') { $row = $row + ' w ' }
                elseif ($c -eq 'BUILDING') { $row = $row + ' B ' }
                elseif ($c -eq 'OOB') { $row = $row + ' o ' }
                else { $row = $row + ' . ' }
            }
        }
        Write-Output ("  y={0,-4} {1}" -f ($y * 4), $row)
    }
    Write-Output "  blocked tiles=$bad   frontage street=$frontStreet/$frontTotal   other streets: $($other -join ', ')"
}