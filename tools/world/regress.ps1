# tools/world/regress.ps1 — 每批改完的回归：m01–m05 自动通关（tests/autoplay.js，过场跳过），在 8081 上跑
#   用法：powershell -File tools\world\regress.ps1 -Tag after [-Extra "&world=0"]
#   截图 / 结果：C:\Users\pc\nancy-shots\world-ap-<Tag>-<关卡>-*.jpg / -result.json；最后打印一张汇总表
param([string]$Tag = 'after', [string]$Extra = '', [string]$Port = '8081', [string]$Missions = 'm01,m02,m03,m04,m05')
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent | Split-Path -Parent)
$rows = @()
foreach ($m in $Missions.Split(',')) {
  $env:URL = "http://127.0.0.1:$Port/?act1=$m$Extra"; $env:AP_MAX = '480'
  $label = "world-ap-$Tag-$m"
  $t0 = Get-Date
  node C:\Users\pc\gta-pro.js $label tests\autoplay.js *> $null
  $r = Get-Content "C:\Users\pc\nancy-shots\$label-result.json" -Raw -Encoding UTF8 | ConvertFrom-Json
  $end = ($r.notes | Where-Object { $_.end }) | Select-Object -Last 1
  $next = ($r.notes | Where-Object { $_.next }) | Select-Object -Last 1
  $stuck = @($r.notes | Where-Object { $_.STUCK }).Count
  $rows += [pscustomobject]@{ mission = $m; secs = $r.secs; next = $(if ($next) { $next.next } else { '' }); fails = (@($end.fails) -join '|'); stuck = $stuck; errs = @($r.errs).Count; warn = (@($r.logs) | Select-Object -First 3) -join ' // '; fail = $r.fail }
}
$rows | Format-Table -AutoSize | Out-String -Width 300
$rows | ConvertTo-Json -Depth 4 | Set-Content "C:\Users\pc\nancy-shots\world-ap-$Tag-summary.json" -Encoding UTF8
