$ErrorActionPreference = 'Stop'
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json
$town = Get-Content 'C:\Users\pc\gta-web\godot\data\town.json' -Raw | ConvertFrom-Json

$lots = @(
    @{ tag = 'MAIN';    x = 172; y = 128; w = 16; d = 9 },
    @{ tag = 'GROCERY'; x = 272; y = 16;  w = 14; d = 18 },
    @{ tag = 'ARCADE';  x = 276; y = 48;  w = 12; d = 6 },
    @{ tag = 'DINER';   x = 200; y = 356; w = 14; d = 11 },
    @{ tag = 'POLICE';  x = 232; y = 304; w = 14; d = 12 }
)

foreach ($L in $lots) {
    $x0 = $L.x; $y0 = $L.y; $x1 = $L.x + $L.w; $y1 = $L.y + $L.d
    Write-Output ("=== $($L.tag) rect x[$x0..$x1] y[$y0..$y1] ===")

    $hits = @()
    foreach ($b in $town.buildings) {
        $bx0 = [double]$b.x; $by0 = [double]$b.y; $bx1 = $bx0 + [double]$b.w; $by1 = $by0 + [double]$b.d
        $ox = [Math]::Min($x1, $bx1) - [Math]::Max($x0, $bx0)
        $oy = [Math]::Min($y1, $by1) - [Math]::Max($y0, $by0)
        if ($ox -gt 0 -and $oy -gt 0) { $hits += "id=$($b.id) at ($bx0,$by0) $($b.w)x$($b.d) overlap=${ox}x${oy}" }
    }
    Write-Output ("  town.json buildings overlapping: " + $hits.Count)
    foreach ($h in $hits) { Write-Output ("    " + $h) }

    $rh = @()
    foreach ($r in $world.roads) {
        $rx = [double]$r.x; $ry = [double]$r.y
        if ($rx -ge $x0 -and $rx -lt $x1 -and $ry -ge $y0 -and $ry -lt $y1) { $rh += "road tile ($rx,$ry) $($r.c)" }
    }
    Write-Output ("  world3d road tiles inside: " + $rh.Count)
    foreach ($h in $rh) { Write-Output ("    " + $h) }

    $fh = @()
    foreach ($f in $world.forest) {
        $fx = [double]$f.x; $fy = [double]$f.y
        if ($fx -ge $x0 -and $fx -lt $x1 -and $fy -ge $y0 -and $fy -lt $y1) { $fh += "forest cell ($fx,$fy)" }
    }
    Write-Output ("  world3d forest cells inside: " + $fh.Count)
    foreach ($h in $fh) { Write-Output ("    " + $h) }

    $wh = 0
    foreach ($c in $world.water) {
        $fx = [double]$c.x; $fy = [double]$c.y
        if ($fx -ge $x0 -and $fx -lt $x1 -and $fy -ge $y0 -and $fy -lt $y1) { $wh++ }
    }
    Write-Output ("  world3d water cells inside: $wh")

    # props / objects that would sit inside the box
    $oh = @()
    foreach ($o in $world.objects) {
        $ox2 = [double]$o.x; $oy2 = [double]$o.y
        if ($ox2 -ge $x0 -and $ox2 -lt $x1 -and $oy2 -ge $y0 -and $oy2 -lt $y1) { $oh += "$($o.k) at ($ox2,$oy2)" }
    }
    Write-Output ("  world3d objects inside: " + $oh.Count)
    if ($oh.Count -gt 0 -and $oh.Count -le 8) { foreach ($h in $oh) { Write-Output ("    " + $h) } }
}