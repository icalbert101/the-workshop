[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$AppFolder, [string]$IconSource, [string]$ShortcutFolder = [Environment]::GetFolderPath('Desktop'))
$ErrorActionPreference='Stop'
$appRoot=(Get-Item -LiteralPath $AppFolder).FullName
$executable=Join-Path $appRoot 'The Workshop.exe'
if(!(Test-Path -LiteralPath $executable -PathType Leaf)){throw 'The Workshop executable is missing.'}
$shortcutPath=Join-Path $ShortcutFolder 'The Workshop.lnk'
$shell=New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut($shortcutPath)
if((Test-Path -LiteralPath $shortcutPath) -and $shortcut.TargetPath -ne $executable){throw 'Existing shortcut points elsewhere. It has not been changed.'}
$icon=Join-Path $appRoot 'resources\workshop.ico'
if($IconSource){Copy-Item -LiteralPath $IconSource -Destination $icon -Force}
$shortcut.TargetPath=$executable
$shortcut.WorkingDirectory=$appRoot
$shortcut.Description='The Workshop creative tools'
$shortcut.IconLocation=if(Test-Path -LiteralPath $icon){$icon + ',0'}else{$executable + ',0'}
$shortcut.Save()
$check=$shell.CreateShortcut($shortcutPath)
if($check.TargetPath -ne $executable){throw 'Shortcut verification failed.'}
[Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell) | Out-Null
Write-Host "Desktop shortcut verified: $shortcutPath"
