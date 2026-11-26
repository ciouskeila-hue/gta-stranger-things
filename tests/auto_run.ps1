$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ids = $args
$sum = 'C:\Users\pc\nancy-shots\auto-summary.txt'
foreach ($id in $ids) {
  $env:URL = "http://127.0.0.1:8080/?act1=$id"
  $t0 = Get-Date
  $out = node C:\Users\pc\gta-pro.js "auto-$id" C:\Users\pc\gta-stranger-things\tests\autoplay.js 2>&1 | Out-String
  $res = "C:\Users\pc\nancy-shots\auto-$id-result.json"
  $line = "### $id  $([int]((Get-Date) - $t0).TotalSeconds)s"
  if (Test-Path $res) {
    $j = Get-Content $res -Raw -Encoding UTF8 | ConvertFrom-Json
    $line += "  errs=$(@($j.errs).Count)"
    if (@($j.errs).Count) { $line += "`n  E: " + (($j.errs | Select-Object -First 3) -join "`n  E: ") }
    foreach ($n in $j.notes) { $line += "`n  " + ($n | ConvertTo-Json -Compress -Depth 5) }
  } else { $line += ' NO RESULT ' + ($out.Substring(0, [Math]::Min(300, $out.Length)) -replace "`r?`n", ' ') }
  Add-Content -Path $sum -Value $line -Encoding UTF8
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -match '--headless' -and $_.CommandLine -notmatch '9341' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1; Get-ChildItem $env:TEMP -Force -Directory -Filter 'gta-pro-*' -ErrorAction SilentlyContinue | ForEach-Object { cmd /c rd /s /q "`"$($_.FullName)`"" 2>$null }   # 测试驱动不删自己的浏览器配置，每关跑完清掉
}
Add-Content -Path $sum -Value "=== DONE ===" -Encoding UTF8
