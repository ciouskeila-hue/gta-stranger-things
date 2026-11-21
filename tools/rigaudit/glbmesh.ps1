param([string]$Path)
$ErrorActionPreference = 'Stop'
$b = [System.IO.File]::ReadAllBytes($Path)
$jlen = [int][BitConverter]::ToUInt32($b, 12)
$json = [System.Text.Encoding]::UTF8.GetString($b, 20, $jlen)
$binOff = 20 + $jlen
$blen = [int][BitConverter]::ToUInt32($b, $binOff)
$bin = New-Object 'byte[]' $blen
[Array]::Copy($b, $binOff + 8, $bin, 0, $blen)
$o = $json | ConvertFrom-Json

$nodes = $o.nodes
$n = $nodes.Count
$par = New-Object 'int[]' $n
for ($i = 0; $i -lt $n; $i++) { $par[$i] = -1 }
for ($i = 0; $i -lt $n; $i++) {
  $ch = $nodes[$i].children
  if ($null -ne $ch) { foreach ($c in @($ch)) { $par[[int]$c] = $i } }
}
function GetMatrix($idx) {
  $nd = $global:nodes[$idx]
  $tx = 0.0; $ty = 0.0; $tz = 0.0
  if ($null -ne $nd.translation) { $tx = [double]$nd.translation[0]; $ty = [double]$nd.translation[1]; $tz = [double]$nd.translation[2] }
  $qx = 0.0; $qy = 0.0; $qz = 0.0; $qw = 1.0
  if ($null -ne $nd.rotation) { $qx = [double]$nd.rotation[0]; $qy = [double]$nd.rotation[1]; $qz = [double]$nd.rotation[2]; $qw = [double]$nd.rotation[3] }
  $sx = 1.0; $sy = 1.0; $sz = 1.0
  if ($null -ne $nd.scale) { $sx = [double]$nd.scale[0]; $sy = [double]$nd.scale[1]; $sz = [double]$nd.scale[2] }
  $r00 = 1.0 - 2.0 * ($qy * $qy + $qz * $qz); $r01 = 2.0 * ($qx * $qy - $qz * $qw); $r02 = 2.0 * ($qx * $qz + $qy * $qw)
  $r10 = 2.0 * ($qx * $qy + $qz * $qw); $r11 = 1.0 - 2.0 * ($qx * $qx + $qz * $qz); $r12 = 2.0 * ($qy * $qz - $qx * $qw)
  $r20 = 2.0 * ($qx * $qz - $qy * $qw); $r21 = 2.0 * ($qy * $qz + $qx * $qw); $r22 = 1.0 - 2.0 * ($qx * $qx + $qy * $qy)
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
  if ($script:par[$idx] -lt 0) { $script:cache[$idx] = $l; return $l }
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

# find mesh node
$meshNode = -1
for ($i = 0; $i -lt $n; $i++) { if ($null -ne $nodes[$i].mesh) { $meshNode = $i; break } }
$nm = GetGlobalM $meshNode
"mesh node = {0}  ({1})" -f $meshNode, $nodes[$meshNode].name

$vertexSets = New-Object 'System.Collections.Generic.List[object]'
foreach ($prim in @($o.meshes[0].primitives)) {
  $acc = $o.accessors[[int]$prim.attributes.POSITION]
  $bv = $o.bufferViews[[int]$acc.bufferView]
  $off = 0
  if ($null -ne $bv.byteOffset) { $off = [int]$bv.byteOffset }
  $base = $off + [int]$acc.byteOffset
  $count = [int]$acc.count
  $stride = 12
  if ($null -ne $bv.byteStride) { $stride = [int]$bv.byteStride }
  $pts = New-Object 'System.Collections.Generic.List[object]'
  for ($v = 0; $v -lt $count; $v++) {
    $o2 = $base + $v * $stride
    $px = [BitConverter]::ToSingle($bin, $o2)
    $py = [BitConverter]::ToSingle($bin, $o2 + 4)
    $pz = [BitConverter]::ToSingle($bin, $o2 + 8)
    # node transform (row-major 3x3 + t)
    $wx = $nm[0] * $px + $nm[1] * $py + $nm[2] * $pz + $nm[9]
    $wy = $nm[3] * $px + $nm[4] * $py + $nm[5] * $pz + $nm[10]
    $wz = $nm[6] * $px + $nm[7] * $py + $nm[8] * $pz + $nm[11]
    $pts.Add(@($wx, $wy, $wz))
  }
  $vertexSets.Add($pts)
  "prim: {0} verts, acc min={1} max={2}" -f $count, ($acc.min -join ','), ($acc.max -join ',')
}
"total verts = {0}" -f (($vertexSets | ForEach-Object { $_.Count } | Measure-Object -Sum).Sum)

"--- silhouette by height band: max |x| with |z|<0.30 (torso/hips), and the front surface ---"
$all = @()
foreach ($s in $vertexSets) { foreach ($p in $s) { $all += , $p } }
"bounds: x {0:F3}..{1:F3}   y {2:F3}..{3:F3}   z {4:F3}..{5:F3}" -f `
  (($all | ForEach-Object { $_[0] } | Measure-Object -Minimum).Minimum), (($all | ForEach-Object { $_[0] } | Measure-Object -Maximum).Maximum), `
  (($all | ForEach-Object { $_[1] } | Measure-Object -Minimum).Minimum), (($all | ForEach-Object { $_[1] } | Measure-Object -Maximum).Maximum), `
  (($all | ForEach-Object { $_[2] } | Measure-Object -Minimum).Minimum), (($all | ForEach-Object { $_[2] } | Measure-Object -Maximum).Maximum)

$y0 = 0.94; $y1 = 1.30; $step = 0.03
for ($y = $y1; $y -ge $y0; $y -= $step) {
  $mx = 0.0; $mz = -99.0
  $xl = 99.0; $xr = -99.0
  foreach ($p in $all) {
    if ([math]::Abs($p[1] - $y) -gt $step * 0.6) { continue }
    if ([math]::Abs($p[2]) -gt 0.30) { continue }
    if ($p[0] -gt $mx) { $mx = $p[0] }
    if ($p[0] -lt $xl) { $xl = $p[0] }
    if ($p[0] -gt $xr) { $xr = $p[0] }
    if ($p[2] -gt $mz) { $mz = $p[2] }
  }
  "y={0:F2}  halfWidth=+{1:F3}/-{2:F3}   frontZ=+{3:F3}" -f $y, $mx, (-$xl), $mz
}
"--- arm-level bands (hand hang target sits near y=1.02) ---"
foreach ($y in @(1.00,1.02,1.04,1.06,1.08)) {
  $row = @()
  foreach ($p in $all) {
    if ([math]::Abs($p[1] - $y) -gt 0.012) { continue }
    $row += , $p
  }
  if ($row.Count -eq 0) { continue }
  $mx = ($row | ForEach-Object { $_[0] } | Measure-Object -Maximum).Maximum
  $mz = ($row | ForEach-Object { $_[2] } | Measure-Object -Maximum).Maximum
  $mnz = ($row | ForEach-Object { $_[2] } | Measure-Object -Minimum).Minimum
  "y={0:F2} n={1} maxX={2:F3} z {3:F3}..{4:F3}" -f $y, $row.Count, $mx, $mnz, $mz
}