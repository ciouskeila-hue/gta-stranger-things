$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ids = $args
if (-not $ids -or $ids.Count -eq 0) { $ids = 'm11','m12','m13','m14','m15','m16','m17','m18','m19','m20','m21','m22','m23','m24','m25','m26','m27','m28','m29','m30','m31','m32','m33','m33a','m33b','m33c','m33d','m33e','m34','m35','m36','m37','m38','m39','m40','m41','m42' }
$sum = 'C:\Users\pc\nancy-shots\smoke-summary.txt'
foreach ($id in $ids) {
  $env:URL = "http://127.0.0.1:8080/?act1=$id"
  $t0 = Get-Date
  $out = node C:\Users\pc\gta-pro.js "smoke-$id" C:\Users\pc\gta-stranger-things\tests\smoke_all.js 2>&1 | Out-String
  $res = "C:\Users\pc\nancy-shots\smoke-$id-result.json"
  $line = "$id  $([int]((Get-Date) - $t0).TotalSeconds)s  "
  if (Test-Path $res) { try { $j = Get-Content $res -Raw -Encoding UTF8 | ConvertFrom-Json; $n = $j.notes; $pl = ($n | Where-Object { $_.playable -ne $null } | Select-Object -First 1).playable; $f = ($n | Where-Object { $_.fps } | Select-Object -Last 1).fps.fps; $line += "play=$pl fps=$f errs=$(@($j.errs).Count) logs=$(@($j.logs).Count)"; if (@($j.errs).Count) { $line += "  E: " + (($j.errs | Select-Object -First 2) -join ' || ') } } catch { $line += 'parse fail' } } else { $line += 'NO RESULT: ' + ($out.Substring(0, [Math]::Min(300, $out.Length)) -replace "`r?`n", ' ') }
  Add-Content -Path $sum -Value $line -Encoding UTF8
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -match '--headless' -and $_.CommandLine -notmatch '9341' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1; Get-ChildItem $env:TEMP -Force -Directory -Filter 'gta-pro-*' -ErrorAction SilentlyContinue | ForEach-Object { cmd /c rd /s /q "`"$($_.FullName)`"" 2>$null }   # 测试驱动不删自己的浏览器配置，每关跑完清掉
}
Add-Content -Path $sum -Value "=== DONE ===" -Encoding UTF8
