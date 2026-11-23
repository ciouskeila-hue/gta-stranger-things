# run_town.ps1 <names> [extra args] — 取 GPU 锁后跑 build_town.py，结束必删锁（只删自己的锁）
param([string]$names = 'wheeler_house', [string]$extra = '')
$lock = 'C:\Users\pc\gpu.lock'
$me = 'town-buildings ' + (Get-Date -Format s)
for ($i = 0; $i -lt 90; $i++) {
  if (Test-Path $lock) {
    $age = ((Get-Date) - (Get-Item $lock).LastWriteTime).TotalMinutes
    if ($age -lt 15) { Write-Output "lock busy ($([math]::Round($age,1)) min): $(Get-Content $lock -Raw)"; Start-Sleep -Seconds 20; continue }
  }
  break
}
if ((Test-Path $lock) -and (((Get-Date) - (Get-Item $lock).LastWriteTime).TotalMinutes -lt 15)) { Write-Output 'GAVE UP waiting for lock'; exit 2 }
Set-Content -Path $lock -Value $me
try {
  $bl = 'C:\Users\pc\gta-stranger-things\toolchain\blender\blender-4.5.16-windows-x64\blender.exe'
  $py = 'C:\Users\pc\gta-stranger-things\tools\blender\town\build_town.py'
  $log = "C:\Users\pc\gta-stranger-things\tools\blender\town\build_$($names -replace ',','_').log"
  $args2 = @('-b', '--factory-startup', '--python', $py, '--', $names) + ($extra -split ' ' | Where-Object { $_ })
  & $bl @args2 *> $log
  Write-Output "exit $LASTEXITCODE"
  Get-Content $log | Select-String -Pattern '\[town|Error|error|Traceback|File "' | Select-Object -Last 60 | ForEach-Object { $_.Line }
} finally {
  if ((Test-Path $lock) -and ((Get-Content $lock -Raw).Trim() -eq $me)) { Remove-Item $lock }
}
