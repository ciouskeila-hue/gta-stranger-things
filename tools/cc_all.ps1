$ErrorActionPreference = 'Continue'
Set-Location C:\Users\pc\gta-stranger-things
$sum = "$env:TEMP\cc_all.txt"; Set-Content $sum "START $(Get-Date)" -Encoding utf8
$lv = if ($args.Count) { $args } else { 'm01','m02','m03','m04','m05' }
foreach ($m in $lv) {
  $env:URL = "http://127.0.0.1:8080/?act1=$m"; $env:AP_MAX = '300'
  Remove-Item "C:\Users\pc\nancy-shots\cc-$m-*" -ErrorAction SilentlyContinue
  $p = Start-Process node -ArgumentList 'C:\Users\pc\gta-pro.js', "cc-$m", 'tests\cine_cap.js' -NoNewWindow -PassThru -RedirectStandardOutput "$env:TEMP\cc-$m.log" -RedirectStandardError "$env:TEMP\cc-$m.err"
  if (-not $p.WaitForExit(480000)) { $p.Kill(); Add-Content $sum "== $m TIMEOUT" -Encoding utf8 }
  $n = (Get-ChildItem "C:\Users\pc\nancy-shots\cc-$m-s*.jpg" -ErrorAction SilentlyContinue).Count
  Add-Content $sum "== $m shots=$n" -Encoding utf8
}
Add-Content $sum "DONE $(Get-Date)" -Encoding utf8
