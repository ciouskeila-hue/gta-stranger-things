# Decompile the game's managed assemblies to readable C#.
#
# ILSpy's CSharpDecompiler is a library, not a CLI, and the machine has no
# dotnet SDK, so it is loaded into PowerShell (which runs on .NET Framework
# 4.8). That constrains the dependency set: the decompiler must be driven with
# net461/net462 builds of System.Reflection.Metadata etc., not the net10 ones
# nuget resolves by default. toolchain/ilspy3 holds that working set.
#
# A CSharpDecompiler built from a bare PEFile (no resolver) throws a
# NullReferenceException on every type, so the assembly is opened with a
# UniversalAssemblyResolver pointed at the game's own Managed folder.
param(
  [string]$Asm = 'C:\Users\pc\gta-web\apkwork\managed\Assembly-CSharp.dll',
  [string]$Out = 'C:\Users\pc\gta-web\apkwork\decompiled'
)

$here = 'C:\Users\pc\gta-web\toolchain\ilspy3'
Add-Type -Path (Join-Path $here 'ICSharpCode.Decompiler.dll')

$refDir = Split-Path -Parent $Asm
$settings = New-Object ICSharpCode.Decompiler.DecompilerSettings
$settings.ThrowOnAssemblyResolveErrors = $false
$settings.ShowXmlDocumentation = $false

New-Item -ItemType Directory $Out -Force | Out-Null

$resolver = New-Object ICSharpCode.Decompiler.Metadata.UniversalAssemblyResolver($Asm, $false, $null, $refDir)
$pe = New-Object ICSharpCode.Decompiler.Metadata.PEFile($Asm, [System.Reflection.PortableExecutable.PEStreamOptions]::Default, [System.Reflection.Metadata.MetadataReaderOptions]::Default)
$decompiler = New-Object ICSharpCode.Decompiler.CSharp.CSharpDecompiler($pe, $resolver, $settings)

$handles = @()
foreach ($t in $pe.Metadata.TypeDefinitions) {
  $td = $pe.Metadata.GetTypeDefinition($t)
  if ($td.Name.IsNil) { continue }
  if ($pe.Metadata.GetString($td.Name) -eq '<Module>') { continue }
  $handles += $t
}
Write-Host "types: $($handles.Count)"

$n = 0; $fail = 0
foreach ($h in $handles) {
  $td = $pe.Metadata.GetTypeDefinition($h)
  $name = $pe.Metadata.GetString($td.Name)
  $ns = $pe.Metadata.GetString($td.Namespace)
  try {
    $code = $decompiler.DecompileTypeAsString($h)
  } catch {
    if ($fail -lt 5) { Write-Host "skip $ns.$name : $($_.Exception.Message)" }
    $fail++
    continue
  }
  $safe = if ($ns) { ($ns + '.' + $name) } else { $name }
  $safe = $safe -replace '[<>:\*/?|"]', '_'
  [System.IO.File]::WriteAllText((Join-Path $Out ($safe + '.cs')), $code, (New-Object System.Text.UTF8Encoding $false))
  if (++$n % 100 -eq 0) { Write-Host "  $n / $($handles.Count)" }
}
Write-Host "wrote $n files to $Out  (failed $fail)"
