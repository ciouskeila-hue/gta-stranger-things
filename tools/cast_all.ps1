# tools/cast_all.ps1 - run tests/cast_check.js on a list of missions, print a one-line summary per character
param([string[]]$Missions, [string]$Tag = 'cast')
$env:WAIT = '6000'
foreach ($m in $Missions) {
  $env:URL = "http://127.0.0.1:8080/?act1=$m"
  $p = Start-Process node -ArgumentList 'C:\Users\pc\gta-pro.js', "$Tag-$m", 'tests\cast_check.js' -NoNewWindow -PassThru -RedirectStandardOutput "$env:TEMP\cast_$m.log" -RedirectStandardError "$env:TEMP\cast_$m.err"
  $null = $p.WaitForExit(240000); if (-not $p.HasExited) { $p.Kill(); "$m TIMEOUT"; continue }
  node -e "const r=require('C:/Users/pc/nancy-shots/$Tag-$m-result.json');const n=r.notes.find(x=>x.cast);const c=n?n.cast:[];const bad=c.filter(x=>!x.ok);console.log('$m','errs',r.errs.length,JSON.stringify(r.errs).slice(0,200),'| cast',c.length,'| notOk',bad.map(x=>x.name+'/'+x.key).join(',')||'-','|',c.filter(x=>/乔伊斯|霍普|威尔|乔纳森/.test(x.name)).map(x=>x.name+'='+x.key+(x.ok?'':'(X)')).join(' '))"
  Get-ChildItem "$env:TEMP" -Directory -Filter 'gta-pro-*' -ErrorAction SilentlyContinue | ? { $_.LastWriteTime -lt (Get-Date).AddMinutes(-1) } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
}
Remove-Item Env:WAIT
