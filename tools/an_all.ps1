$ErrorActionPreference = 'Continue'
Set-Location C:\Users\pc\gta-stranger-things
$sum = "$env:TEMP\an_all.txt"; Set-Content $sum "START $(Get-Date)" -Encoding utf8
foreach ($m in 'm01','m02','m03','m04','m05') {
  $env:URL = "http://127.0.0.1:8080/?act1=$m"; $env:AP_MAX = '300'
  Remove-Item "C:\Users\pc\nancy-shots\an-$m-*.jpg" -ErrorAction SilentlyContinue
  $p = Start-Process node -ArgumentList 'C:\Users\pc\gta-pro.js', "an-$m", 'tests\anim_probe.js' -NoNewWindow -PassThru -RedirectStandardOutput "$env:TEMP\an-$m.log" -RedirectStandardError "$env:TEMP\an-$m.err"
  if (-not $p.WaitForExit(480000)) { $p.Kill(); Add-Content $sum "== $m TIMEOUT" -Encoding utf8 }
  Add-Content $sum "== $m" -Encoding utf8
  node tools\an_sum.js "an-$m" 2>&1 | Add-Content $sum -Encoding utf8
}
Add-Content $sum "DONE $(Get-Date)" -Encoding utf8
