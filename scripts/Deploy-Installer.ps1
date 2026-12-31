[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$DeliveredRoot)
$ErrorActionPreference='Stop'
$target=(Get-Item -LiteralPath $DeliveredRoot).FullName
if(!(Test-Path -LiteralPath (Join-Path $target 'Portable\The Workshop.exe'))){throw 'Delivered root must contain Portable\The Workshop.exe.'}
$backup=Join-Path $target ('Updates\installer-backup-' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'))
if(Test-Path -LiteralPath $backup){throw 'Backup destination exists; retry after one second.'}
function Deploy-One([string]$Source,[string]$Relative) {
    $destination=Join-Path $target $Relative
    if(Test-Path -LiteralPath $destination){
        $saved=Join-Path $backup $Relative
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($saved)) | Out-Null
        Copy-Item -LiteralPath $destination -Destination $saved
    }
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination)) | Out-Null
    Copy-Item -LiteralPath $Source -Destination $destination -Force
    if((Get-FileHash -LiteralPath $Source).Hash -ne (Get-FileHash -LiteralPath $destination).Hash){throw "Verification failed: $Relative"}
}
foreach($name in @('Install Workshop.cmd','Install-Workshop.ps1','Test-ReleaseManifest.ps1','Pack-Rules.ps1')) {
    Deploy-One (Join-Path $PSScriptRoot $name) $name
    Deploy-One (Join-Path $PSScriptRoot $name) ('Portable\' + $name)
}
foreach($name in @('Install Workshop.cmd','Install-Workshop.ps1','Add-DesktopShortcut.ps1','Test-Installer.ps1','Make-Transfer.ps1','Test-ReleaseManifest.ps1','Write-ReleaseManifest.ps1','Pack-Rules.ps1','Get-ReleaseInventory.ps1')) {
    Deploy-One (Join-Path $PSScriptRoot $name) ('Source\scripts\' + $name)
}
Deploy-One (Join-Path $PSScriptRoot '..\PORTABLE.md') 'PORTABLE.md'
Deploy-One (Join-Path $PSScriptRoot '..\PORTABLE.md') 'Source\PORTABLE.md'
Deploy-One (Join-Path $PSScriptRoot '..\desktop\workshop.ico') 'Portable\resources\workshop.ico'
& (Join-Path $PSScriptRoot 'Add-DesktopShortcut.ps1') -AppFolder (Join-Path $target 'Portable')
Write-Host "Installer scripts deployed and hashes checked. Prior files retained under $backup"
