# tools/world/fps.ps1 — 帧率对比：改前（&world=0）/ 改后交替跑 -Rounds 轮，每轮 m01（骑车段）和 m04（林子里），像素比固定 1、关动态分辨率
#   结果：C:\Users\pc\nancy-shots\world-fps-<before|after>-<关卡>-r<n>-result.json，最后打印汇总（每个机位的 fps 中位数、draw call、三角形）
param([int]$Rounds = 2, [string]$Port = '8081')
Set-Location (Split-Path $PSScriptRoot -Parent | Split-Path -Parent)
$env:WS_FPS_ONLY = '1'
$all = @()
for ($r = 1; $r -le $Rounds; $r++) {
  foreach ($m in @(@{ id = 'm01'; q = 'act1=m01&from=ride' }, @{ id = 'm04'; q = 'act1=m04' })) {
    foreach ($t in 'before', 'after') {
      $extra = if ($t -eq 'before') { '&world=0' } else { '' }
      $env:URL = "http://127.0.0.1:$Port/?$($m.q)$extra"; $label = "world-fps-$t-$($m.id)-r$r"
      node C:\Users\pc\gta-pro.js $label tests\world_shots.js *> $null
      $j = Get-Content "C:\Users\pc\nancy-shots\$label-result.json" -Raw -Encoding UTF8 | ConvertFrom-Json
      $d = ($j.notes | ? { $_.fpsDefault }).fpsDefault; $per = ($j.notes | ? { $_.fpsPer }).fpsPer
      $all += [pscustomobject]@{ round = $r; mission = $m.id; tag = $t; view = 'default'; fps = $d.fps; worstMs = $d.worstMs; calls = $d.callsPerFrame; tris = $d.trisPerFrame }
      foreach ($p in $per.PSObject.Properties) { $all += [pscustomobject]@{ round = $r; mission = $m.id; tag = $t; view = $p.Name; fps = $p.Value.fps; worstMs = $p.Value.worstMs; calls = $p.Value.callsPerFrame; tris = $p.Value.trisPerFrame } }
    }
  }
}
$all | ConvertTo-Json -Depth 3 | Set-Content C:\Users\pc\nancy-shots\world-fps-all.json -Encoding UTF8
$sum = $all | Group-Object mission, view | % {
  $b = @($_.Group | ? tag -eq 'before'); $a = @($_.Group | ? tag -eq 'after')
  $med = { param($x) $s = @($x | Sort-Object); if ($s.Count) { $s[[math]::Floor(($s.Count - 1) / 2)] } else { $null } }
  [pscustomobject]@{ mission = $_.Group[0].mission; view = $_.Group[0].view; fpsBefore = (& $med ($b.fps)); fpsAfter = (& $med ($a.fps)); callsBefore = (& $med ($b.calls)); callsAfter = (& $med ($a.calls)); trisBefore = (& $med ($b.tris)); trisAfter = (& $med ($a.tris)) }
}
$sum | Format-Table -AutoSize | Out-String -Width 250
$sum | ConvertTo-Json | Set-Content C:\Users\pc\nancy-shots\world-fps-summary.json -Encoding UTF8
