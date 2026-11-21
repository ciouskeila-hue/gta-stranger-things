param([string]$Path)
$ErrorActionPreference = 'Stop'
$b = [System.IO.File]::ReadAllBytes($Path)
$jlen = [int][BitConverter]::ToUInt32($b, 12)
$json = [System.Text.Encoding]::UTF8.GetString($b, 20, $jlen)
$o = $json | ConvertFrom-Json

$nodes = $o.nodes
$n = $nodes.Count
$par = New-Object 'int[]' $n
for ($i = 0; $i -lt $n; $i++) { $par[$i] = -1 }
for ($i = 0; $i -lt $n; $i++) {
  $ch = $nodes[$i].children
  if ($null -ne $ch) { foreach ($c in @($ch)) { $par[[int]$c] = $i } }
}

# flat row-major 3x3 + translation, stored as 12 doubles per node
function GetMatrix($idx) {
  $nd = $global:nodes[$idx]
  $tx = 0.0; $ty = 0.0; $tz = 0.0
  if ($null -ne $nd.translation) {
    $tx = [double]$nd.translation[0]; $ty = [double]$nd.translation[1]; $tz = [double]$nd.translation[2]
  }
  $qx = 0.0; $qy = 0.0; $qz = 0.0; $qw = 1.0
  if ($null -ne $nd.rotation) {
    $qx = [double]$nd.rotation[0]; $qy = [double]$nd.rotation[1]; $qz = [double]$nd.rotation[2]; $qw = [double]$nd.rotation[3]
  }
  $sx = 1.0; $sy = 1.0; $sz = 1.0
  if ($null -ne $nd.scale) {
    $sx = [double]$nd.scale[0]; $sy = [double]$nd.scale[1]; $sz = [double]$nd.scale[2]
  }
  # rotation matrix
  $r00 = 1.0 - 2.0 * ($qy * $qy + $qz * $qz); $r01 = 2.0 * ($qx * $qy - $qz * $qw); $r02 = 2.0 * ($qx * $qz + $qy * $qw)
  $r10 = 2.0 * ($qx * $qy + $qz * $qw); $r11 = 1.0 - 2.0 * ($qx * $qx + $qz * $qz); $r12 = 2.0 * ($qy * $qz - $qx * $qw)
  $r20 = 2.0 * ($qx * $qz - $qy * $qw); $r21 = 2.0 * ($qy * $qz + $qx * $qw); $r22 = 1.0 - 2.0 * ($qx * $qx + $qy * $qy)
  # scale applied on the right: columns scaled
  $m = New-Object 'double[]' 12
  $m[0] = $r00 * $sx; $m[1] = $r01 * $sy; $m[2] = $r02 * $sz
  $m[3] = $r10 * $sx; $m[4] = $r11 * $sy; $m[5] = $r12 * $sz
  $m[6] = $r20 * $sx; $m[7] = $r21 * $sy; $m[8] = $r22 * $sz
  $m[9] = $tx; $m[10] = $ty; $m[11] = $tz
  return $m
}

$script:cache = @{}
function GetGlobalM($idx) {
  if ($script:cache.ContainsKey($idx)) { return $script:cache[$idx] }
  $l = GetMatrix $idx
  if ($script:par[$idx] -lt 0) {
    $script:cache[$idx] = $l
    return $l
  }
  $p = GetGlobalM $script:par[$idx]
  $m = New-Object 'double[]' 12
  for ($r = 0; $r -lt 3; $r++) {
    for ($c = 0; $c -lt 3; $c++) {
      $m[$r * 3 + $c] = $p[$r * 3 + 0] * $l[0 * 3 + $c] + $p[$r * 3 + 1] * $l[1 * 3 + $c] + $p[$r * 3 + 2] * $l[2 * 3 + $c]
    }
  }
  $m[9] = $p[0] * $l[9] + $p[1] * $l[10] + $p[2] * $l[11] + $p[9]
  $m[10] = $p[3] * $l[9] + $p[4] * $l[10] + $p[5] * $l[11] + $p[10]
  $m[11] = $p[6] * $l[9] + $p[7] * $l[10] + $p[8] * $l[11] + $p[11]
  $script:cache[$idx] = $m
  return $m
}

$byName = @{}
for ($i = 0; $i -lt $n; $i++) { $byName[[string]$nodes[$i].name] = $i }

function P($name) {
  if (-not $byName.ContainsKey($name)) { return $null }
  $m = GetGlobalM $byName[$name]
  return @($m[9], $m[10], $m[11])
}
function Dist($a, $b) {
  return [math]::Sqrt([math]::Pow($a[0] - $b[0], 2) + [math]::Pow($a[1] - $b[1], 2) + [math]::Pow($a[2] - $b[2], 2))
}

"--- bone global rest (glTF axes) ---"
foreach ($nm in @('root', 'hip', 'spine_01', 'spine_02', 'spine_03', 'neck', 'head', 'head_end', 'jaw',
    'shoulder_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'middle_01_l', 'index_01_l',
    'shoulder_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'middle_01_r',
    'upperleg_l', 'lowerleg_l', 'foot_l', 'ball_l', 'foot_end_l',
    'upperleg_r', 'lowerleg_r', 'foot_r', 'ball_r', 'foot_end_r')) {
  $p = P $nm
  if ($null -eq $p) { "{0,-14} MISSING" -f $nm }
  else { "{0,-14} x={1,8:F4} y={2,8:F4} z={3,8:F4}" -f $nm, $p[0], $p[1], $p[2] }
}

"--- derived, rig.gd vocabulary ---"
foreach ($side in @('l', 'r')) {
  $sh = P "upperarm_$side"; $el = P "lowerarm_$side"; $wr = P "hand_$side"; $kn = P "middle_$($side)_x"
  $kn = P "middle_01_$side"
  $ua = Dist $sh $el; $la = Dist $el $wr; $len = Dist $sh $wr; $palm = Dist $wr $kn
  "${side}: shoulder=({0:F4},{1:F4},{2:F4}) ua={3:F4} la={4:F4} len={5:F4} palm={6:F4} la/ua={7:F4}" -f $sh[0], $sh[1], $sh[2], $ua, $la, $len, $palm, ($la / $ua)
}
$hip = P 'hip'; $ul = P 'upperleg_l'; $ll = P 'lowerleg_l'; $ft = P 'foot_l'; $bl = P 'ball_l'; $fe = P 'foot_end_l'
"hip=({0:F4},{1:F4},{2:F4})" -f $hip[0], $hip[1], $hip[2]
"L leg: upperleg=({0:F4},{1:F4},{2:F4}) lowerleg=({0:F4},{1:F4},{2:F4}) foot=({0:F4},{1:F4},{2:F4}) ball=({0:F4},{1:F4},{2:F4}) foot_end=({0:F4},{1:F4},{2:F4})" -f $ul[0], $ul[1], $ul[2], $ll[0], $ll[1], $ll[2], $ft[0], $ft[1], $ft[2], $bl[0], $bl[1], $bl[2], $fe[0], $fe[1], $fe[2]
"thigh={0:F4} shin={1:F4} root_to_ankle={2:F4} dx={3:F4} dy={4:F4}" -f (Dist $ul $ll), (Dist $ll $ft), (Dist $ul $ft), ($ft[0] - $ul[0]), ($ul[1] - $ft[1])
"root_y={0:F4}" -f (P 'root')[1]