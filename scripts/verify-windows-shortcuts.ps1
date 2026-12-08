# Compile and run the installer's shortcut repair macro against an isolated
# Windows Shell link. Run after the first Windows build has cached NSIS.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$cache = if ($env:ELECTRON_BUILDER_CACHE) { $env:ELECTRON_BUILDER_CACHE } else { Join-Path $env:LOCALAPPDATA 'electron-builder\Cache' }
$compiler = Get-ChildItem -Path "$cache\nsis-*" -Recurse -Filter makensis.exe | Select-Object -First 1
$plugin = Get-ChildItem -Path "$cache\nsis-resources-*" -Recurse -Filter WinShell.dll | Where-Object { $_.Directory.Name -eq 'x86-unicode' } | Select-Object -First 1
if (!$compiler -or !$plugin) { throw 'Build the Windows installer once to cache NSIS and WinShell.' }
$fixture = Join-Path $root ('.qa\shortcut-' + [guid]::NewGuid())
$install = Join-Path $fixture 'new install'
$resources = Join-Path $install 'resources'
New-Item -ItemType Directory -Path $resources -Force | Out-Null
$target = Join-Path $install 'SpectorClient.exe'
$icon = Join-Path $resources 'spectorclient.ico'
Copy-Item -LiteralPath "$env:SystemRoot\System32\whoami.exe" -Destination $target
Copy-Item -LiteralPath (Join-Path $root 'build\icon.ico') -Destination $icon
$link = Join-Path $fixture 'SpectorClient.lnk'
$shell = New-Object -ComObject WScript.Shell
$stale = $shell.CreateShortcut($link)
$stale.TargetPath = Join-Path $fixture 'old version\SpectorClient.exe'
$stale.WorkingDirectory = Join-Path $fixture 'old version'
$stale.IconLocation = (Join-Path $fixture 'old version\old.ico') + ',0'
$stale.Save()
$nsis = @'
Unicode true
RequestExecutionLevel user
SilentInstall silent
Name "Shortcut repair fixture"
OutFile "fixture.exe"
!include LogicLib.nsh
!addplugindir /x86-unicode "@PLUGINS@"
!define APP_ID "client.spector.launcher"
!define PRODUCT_NAME "SpectorClient"
!include "@INSTALLER@"
Var appExe
Section
  StrCpy $INSTDIR "$EXEDIR\new install"
  StrCpy $appExe "$INSTDIR\SpectorClient.exe"
  SetOutPath "$INSTDIR"
  !insertmacro refreshSpectorShortcut "$EXEDIR\SpectorClient.lnk"
  !insertmacro refreshSpectorShortcut "$EXEDIR\removed.lnk"
SectionEnd
'@
$scriptPath = Join-Path $fixture 'fixture.nsi'
$installerPath = Join-Path $root 'build\installer.nsh'
$nsis.Replace('@PLUGINS@', $plugin.DirectoryName).Replace('@INSTALLER@', $installerPath) | Set-Content -Encoding UTF8 -LiteralPath $scriptPath
& $compiler.FullName /V2 $scriptPath
if ($LASTEXITCODE) { throw 'Shortcut repair fixture did not compile.' }
$process = Start-Process -FilePath (Join-Path $fixture 'fixture.exe') -Wait -PassThru -WindowStyle Hidden
if ($process.ExitCode) { throw 'Shortcut repair fixture failed.' }
$updated = $shell.CreateShortcut($link)
if ($updated.TargetPath -ne $target -or $updated.WorkingDirectory -ne $install -or $updated.IconLocation -ne "$icon,0") {
  throw "Unexpected shortcut: target=$($updated.TargetPath) icon=$($updated.IconLocation) workingDirectory=$($updated.WorkingDirectory)"
}
$folder = (New-Object -ComObject Shell.Application).NameSpace($fixture)
$appID = $folder.ParseName('SpectorClient.lnk').ExtendedProperty('System.AppUserModel.ID')
if ($appID -ne 'client.spector.launcher') { throw "Unexpected shortcut AppUserModelID: $appID" }
if (Test-Path -LiteralPath (Join-Path $fixture 'removed.lnk')) { throw 'A removed shortcut was recreated.' }
Write-Output 'PASS Windows shortcut repair: target, icon, working directory, AppUserModelID and deliberately removed link.'
