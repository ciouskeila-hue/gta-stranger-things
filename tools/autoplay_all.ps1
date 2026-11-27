# tools/autoplay_all.ps1 - run tests/autoplay.js on a list of missions; print outcome per mission
param([string[]]$Missions, [string]$Tag = 'ap', [int]$Max = 420)
$env:AP_MAX = "$Max"
foreach ($m in $Missions) {
  $env:URL = "http://127.0.0.1:8080/?act1=$m"
  $p = Start-Process node -ArgumentList 'C:\Users\pc\gta-pro.js', "$Tag-$m", 'tests\autoplay.js' -NoNewWindow -PassThru -RedirectStandardOutput "$env:TEMP\ap_$m.log" -RedirectStandardError "$env:TEMP\ap_$m.err"
  $null = $p.WaitForExit(($Max + 180) * 1000); if (-not $p.HasExited) { $p.Kill(); "$m TIMEOUT(process)"; continue }
  node -e "const r=require('C:/Users/pc/nancy-shots/$Tag-$m-result.json');const n=Object.assign({},...r.notes.filter(x=>x&&typeof x==='object'));console.log('$m','secs',r.secs,'errs',r.errs.length,JSON.stringify(r.errs).slice(0,300),'| end',JSON.stringify(n.end||n.result||n.outcome||n.done||null).slice(0,200),'| fails',JSON.stringify(n.fails||[]).slice(0,200),'| stuck',JSON.stringify(n.stuck||n.stuckAt||null).slice(0,160))"
  Get-ChildItem "$env:TEMP" -Directory -Filter 'gta-pro-*' -ErrorAction SilentlyContinue | ? { $_.LastWriteTime -lt (Get-Date).AddMinutes(-1) } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
}
Remove-Item Env:AP_MAX
