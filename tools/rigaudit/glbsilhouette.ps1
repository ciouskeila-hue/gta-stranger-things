param([string]$Path, [string]$Label, [double]$HandY)
$ErrorActionPreference = 'Stop'
$b = [System.IO.File]::ReadAllBytes($Path)
$jlen = [int][BitConverter]::ToUInt32($b, 12)
$json = [System.Text.Encoding]::UTF8.GetString($b, 20, $jlen)
$binOff = 20 + $jlen
$blen = [int][BitConverter]::ToUInt32($b, $binOff)
$bin = New-Object 'byte[]' $blen
[Array]::Copy($b, $binOff + 8, $bin, 0, $blen)
$o = $json | ConvertFrom-Json
$nodes = $o.nodes; $n = $nodes.Count
$par = New-Object 'int[]' $n
for ($i = 0; $i -lt $n; $i++) { $par[$i] = -1 }
for ($i = 0; $i -lt $n; $i++) { $ch = $nodes[$i].children; if ($null -ne $ch) { foreach ($c in @($ch)) { $par[[int]$c] = $i } } }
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
  for ($r = 0; $r -lt 3; $r++) { for ($c = 0; $c -lt 3; $c++) {
      $m[$r * 3 + $c] = $p[$r * 3 + 0] * $l[0 * 3 + $c] + $p[$r * 3 + 1] * $l[1 * 3 + $c] + $p[$r * 3 + 2] * $l[2 * 3 + $c] } }
  $m[9] = $p[0] * $l[9] + $p[1] * $l[10] + $p[2] * $l[11] + $p[9]
  $m[10] = $p[3] * $l[9] + $p[4] * $l[10] + $p[5] * $l[11] + $p[10]
  $m[11] = $p[6] * $l[9] + $p[7] * $l[10] + $p[8] * $l[11] + $p[11]
  $script:cache[$idx] = $m
  return $m
}
$meshNode = -1
for ($i = 0; $i -lt $n; $i++) { if ($null -ne $nodes[$i].mesh) { $meshNode = $i; break } }
$nm = GetGlobalM $meshNode
$xs = New-Object 'System.Collections.ArrayList'
$ys = New-Object 'System.Collections.ArrayList'
$zs = New-Object 'System.Collections.ArrayList'
foreach ($prim in @($o.meshes[0].primitives)) {
  $acc = $o.accessors[[int]$prim.attributes.POSITION]
  $bv = $o.bufferViews[[int]$acc.bufferView]
  $off = 0; if ($null -ne $bv.byteOffset) { $off = [int]$bv.byteOffset }
  $base = $off + [int]$acc.byteOffset
  $cnt = [int]$acc.count
  $stride = 12; if ($null -ne $bv.byteStride) { $stride = [int]$bv.byteStride }
  for ($v = 0; $v -lt $cnt; $v++) {
    $o2 = $base + $v * $stride
    $px = [BitConverter]::ToSingle($bin, $o2); $py = [BitConverter]::ToSingle($bin, $o2 + 4); $pz = [BitConverter]::ToSingle($bin, $o2 + 8)
    $wx = $nm[0] * $px + $nm[1] * $py + $nm[2] * $pz + $nm[9]
    $wy = $nm[3] * $px + $nm[4] * $py + $nm[5] * $pz + $nm[10]
    $wz = $nm[6] * $px + $nm[7] * $py + $nm[8] * $pz + $nm[11]
    [void]$xs.Add($wx); [void]$ys.Add($wy); [void]$zs.Add($wz)
  }
}
"=== $Label : torso silhouette, |x| < 0.30 only (arms excluded) ==="
"  y      halfW(+)   halfW(-)   frontZ   backZ   n"
for ($y = $HandY + 0.18; $y -ge $HandY - 0.14; $y -= 0.02) {
  $mx = 0.0; $mn = 0.0; $fz = -99.0; $bz = 99.0; $c = 0
  for ($i = 0; $i -lt $xs.Count; $i++) {
    if ([math]::Abs($ys[$i] - $y) -gt 0.010) { continue }
    if ([math]::Abs($xs[$i]) -gt 0.30) { continue }
    $c++
    if ($xs[$i] -gt $mx) { $mx = $xs[$i] }
    if ($xs[$i] -lt $mn) { $mn = $xs[$i] }
    if ($zs[$i] -gt $fz) { $fz = $zs[$i] }
    if ($zs[$i] -lt $bz) { $bz = $zs[$i] }
  }
  if ($c -eq 0) { continue }
  $mark = ''
  if ([math]::Abs($y - $HandY) -lt 0.011) { $mark = '   <== hand hang height' }
  "y={0:F3}  {1,7:F3}   {2,7:F3}   {3,7:F3}  {4,7:F3}  n={5}{6}" -f $y, $mx, (-$mn), $fz, $bz, $c, $mark
}