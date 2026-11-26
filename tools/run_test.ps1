# tools/run_test.ps1 — 跑一个 gta-pro 测试并清掉它留下的临时浏览器配置（gta-pro.js 自己不删，攒多了会把 C 盘写满）
#   powershell -File tools\run_test.ps1 <label> <script> <url> [apMax]
param([string]$label, [string]$script, [string]$url, [string]$apMax = '300')
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location C:\Users\pc\gta-stranger-things
$before = @(Get-ChildItem $env:TEMP -Directory -Filter 'gta-pro-*' -Force -ErrorAction SilentlyContinue | ForEach-Object Name)
Remove-Item "C:\Users\pc\nancy-shots\$label-*" -ErrorAction SilentlyContinue
$env:URL = $url; $env:AP_MAX = $apMax
node C:\Users\pc\gta-pro.js $label $script *> "$env:TEMP\$label.log"
Get-ChildItem $env:TEMP -Directory -Filter 'gta-pro-*' -Force -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Name } | ForEach-Object { cmd /c rd /s /q "`"$($_.FullName)`"" 2>$null }
$r = "C:\Users\pc\nancy-shots\$label-result.json"
if (Test-Path $r) { $j = Get-Content $r -Raw -Encoding UTF8 | ConvertFrom-Json; "secs=$($j.secs) errs=$(@($j.errs).Count) fail=$($j.fail)"; $j.errs | Select-Object -First 5; ($j.shots -join ' | ') } else { "NO RESULT"; Get-Content "$env:TEMP\$label.log" -Tail 15 }
