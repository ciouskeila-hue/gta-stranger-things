# tools/an_batch.ps1 — 动画探针跑一串关卡（顺序跑，每关清掉临时浏览器配置），最后汇总
#   powershell -File tools\an_batch.ps1 <前缀> m01 m02 ...
param([string]$prefix, [Parameter(ValueFromRemainingArguments = $true)][string[]]$ids)
Set-Location C:\Users\pc\gta-stranger-things
foreach ($m in $ids) {
  powershell -ExecutionPolicy Bypass -File tools\run_test.ps1 "$prefix-$m" tests\anim_probe.js "http://127.0.0.1:8080/?act1=$m" 300 | Out-Null
}
$labs = $ids | ForEach-Object { "$prefix-$_" }
node tests\anim_sum.js @labs
