$ErrorActionPreference = 'Stop'
$TILE = 4.0
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$hard   = New-Object 'bool[]' 16128
$street = New-Object 'bool[]' 16128
$forest = New-Object 'bool[]' 16128
$water  = New-Object 'bool[]' 16128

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

$sites = @(
    @{ t = 'main_street'; x = 300; y = 188; w = 16; d = 9 },
    @{ t = 'main_street'; x = 328; y = 212; w = 16; d = 9 },
    @{ t = 'main_street'; x = 468; y = 96;  w = 16; d = 9 },
    @{ t = 'main_street'; x = 272; y = 20;  w = 9;  d = 16 },
    @{ t = 'diner'; x = 300; y = 188; w = 14; d = 11 },
    @{ t = 'diner'; x = 468; y = 96;  w = 14; d = 11 },
    @{ t = 'grocery'; x = 328; y = 212; w = 18; d = 14 },
    @{ t = 'grocery'; x = 416; y = 260; w = 18; d = 14 },
    @{ t = 'grocery'; x = 272; y = 16;  w = 14; d = 18 },
    @{ t = 'arcade'; x = 304; y = 188; w = 12; d = 6 },
    @{ t = 'arcade'; x = 328; y = 192; w = 6;  d = 12 },
    @{ t = 'arcade'; x = 276; y = 48;  w = 12; d = 6 },
    @{ t = 'arcade'; x = 424; y = 80;  w = 6;  d = 12 },
    @{ t = 'police'; x = 300; y = 188; w = 14; d = 12 },
    @{ t = 'police'; x = 172; y = 128; w = 14; d = 12 },
    @{ t = 'police'; x = 328; y = 212; w = 12; d = 14 }
)

foreach ($s in $sites) {
    $tx = [int]($s.x / 4); $ty = [int]($s.y / 4)
    $tw = [int][Math]::Ceiling($s.w / 4); $td = [int][Math]::Ceiling($s.d / 4)
    Write-Output ("--- " + $s.t + "  origin=(" + $s.x + "," + $s.y + ") " + $s.w + "x" + $s.d + "  tiles=(" + $tx + "," + $ty + ") " + $tw + "x" + $td + " ---")
    $minX = [Math]::Max(0, $tx - 3); $maxX = [Math]::Min(167, $tx + $tw + 2)
    $minY = [Math]::Max(0, $ty - 3); $maxY = [Math]::Min(95, $ty + $td + 2)
    # column header in 4 m ticks
    $hdr = "      "
    for ($x = $minX; $x -le $maxX; $x++) { if (($x % 5) -eq 0) { $hdr = $hdr + [string]([int](($x * 4) / 100)) } else { $hdr = $hdr + ' ' } }
    Write-Output $hdr
    for ($y = $minY; $y -le $maxY; $y++) {
        $line = (([string]($y * 4)).PadLeft(4)) + "  "
        for ($x = $minX; $x -le $maxX; $x++) {
            $ix = $y * 168 + $x
            $inLot = ($x -ge $tx) -and ($x -lt ($tx + $tw)) -and ($y -ge $ty) -and ($y -lt ($ty + $td))
            $ch = '.'
            if ($hard[$ix]) { $ch = 'B' }
            elseif ($water[$ix]) { $ch = '~' }
            elseif ($forest[$ix]) { $ch = 'f' }
            if ($inLot) { $ch = '[' + $ch + ']' } else { $ch = ' ' + $ch + ' ' }
            $line = $line + $ch
        }
        Write-Output $line
    }
    Write-Output ""
}