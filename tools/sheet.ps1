# tools/sheet.ps1 — 拼截图 → b64，打印第 0 段（后续段用 node tools\b64chunk.js <name> <i>）
#   powershell -File tools\sheet.ps1 <name> <cols> <cellW> <quality> <label> <idx...>
param([string]$name, [int]$cols, [int]$cw, [double]$q, [string]$label, [Parameter(ValueFromRemainingArguments = $true)][string[]]$idx)
$f = $idx | ForEach-Object { "C:\Users\pc\nancy-shots\$label-$_.jpg" }
node C:\Users\pc\gta-sheet.js $name $cols $cw $q @f | Out-Null
Get-ChildItem $env:TEMP -Directory -Filter 'gta-sheet-*' | ForEach-Object { cmd /c rd /s /q "`"$($_.FullName)`"" 2>$null }
node C:\Users\pc\gta-stranger-things\tools\b64chunk.js $name 0
