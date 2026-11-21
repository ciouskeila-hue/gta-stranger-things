$ErrorActionPreference = 'Stop'
$world = Get-Content 'C:\Users\pc\gta-web\godot\data\world3d.json' -Raw | ConvertFrom-Json

$lots = @(
    @{ tag = 'MAIN';    x = 328; y = 192; w = 9;  d = 16 },
    @{ tag = 'DINER';   x = 200; y = 356; w = 14; d = 11 },
    @{ tag = 'GROCERY'; x = 268; y = 300; w = 14; d = 18 },
    @{ tag = 'ARCADE-A'; x = 276; y = 48; w = 12; d = 6 },
    @{ tag = 'ARCADE-B'; x = 348; y = 36; w = 12; d = 6 },
    @{ tag = 'ARCADE-C'; x = 308; y = 188; w = 6; d = 12 },
    @{ tag = 'ARCADE-D'; x = 424; y = 88; w = 6;  d = 12 },
    @{ tag = 'POLICE-A'; x = 112; y = 224; w = 14; d = 12 },
    @{ tag = 'POLICE-B'; x = 268; y = 320; w = 12; d = 14 },
    @{ tag = 'POLICE-C'; x = 204; y = 340; w = 12; d = 14 }
)

foreach ($L in $lots) {
    $x0 = $L.x; $y0 = $L.y; $x1 = $L.x + $L.w; $y1 = $L.y + $L.d
    $in = @()
    foreach ($o in $world.objects) {
        $mx = [double]$o.mx; $my = [double]$o.my
        if ($mx -ge $x0 -and $mx -lt $x1 -and $my -ge $y0 -and $my -lt $y1) {
            $proto = ''
            if ($o.props -ne $null) { $proto = [string]$o.props.Proto }
            $in += "$($o.type)/$($o.name) at ($mx,$my) proto='$proto'"
        }
    }
    Write-Output ("[$($L.tag)] objects inside: $($in.Count)")
    foreach ($i in $in) { Write-Output ("    " + $i) }
}