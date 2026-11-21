$ErrorActionPreference = 'Stop'
$contact = 0.58
$N = 2000
function Fz($p) {
  if ($p -lt $contact) { return 1.0 - 2.0 * $p / $contact }
  $u = ($p - $contact) / (1.0 - $contact)
  return -1.0 + 2.0 * ($u * $u * (3.0 - 2.0 * $u))
}
$names = @('current  sin(2pi p)', 'correct -cos(2pi p)', 'negated -sin(2pi p)')
foreach ($name in $names) {
  $fa = New-Object 'double[]' $N
  $ff = New-Object 'double[]' $N
  for ($i = 0; $i -lt $N; $i++) {
    $p = ($i + 0.5) / $N
    if ($name -like 'current*') { $fa[$i] = [math]::Sin(2 * [math]::PI * $p) }
    elseif ($name -like 'correct*') { $fa[$i] = -[math]::Cos(2 * [math]::PI * $p) }
    else { $fa[$i] = -[math]::Sin(2 * [math]::PI * $p) }
    $ff[$i] = Fz $p
  }
  $ma = 0.0; $mf = 0.0
  for ($i = 0; $i -lt $N; $i++) { $ma += $fa[$i]; $mf += $ff[$i] }
  $ma /= $N; $mf /= $N
  $num = 0.0; $da = 0.0; $df = 0.0
  for ($i = 0; $i -lt $N; $i++) {
    $x = $fa[$i] - $ma; $y = $ff[$i] - $mf
    $num += $x * $y; $da += $x * $x; $df += $y * $y
  }
  $c = $num / [math]::Sqrt($da * $df)
  "{0,-20} corr(arm_z, foot_z) = {1}" -f $name, $c.ToString('+0.000;-0.000')
}
""
"foot fz is MAX (that leg forward) at p=0.00 and MIN (leg back) near p=0.58..0.79"
"arm sw is MAX (hand forward) at p=0.25"
"Natural counter-swing: same-side hand BACK when that foot is FORWARD => corr near -1"
""
"--- gesture: how far below the chin does 'think' put the hand? ---"
"hopper chin y=1.668  think target y=1.231  -> 0.437 m below the chin"
"a real 'think' puts knuckles AT the chin; 0.437 m is chest/waist height"
""
"--- CROUCH_WALK implication ---"
"hopper thigh 0.4201 shin 0.4232 => 21 deg flexion needs hip-ankle 0.8292 (drop 0.0130 m)"
"current crouch = dy * 0.13 = 0.109 m, which is 8.4x that"