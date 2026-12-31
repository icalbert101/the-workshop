[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Destination,
    [string]$AppFolder = '',
    [string]$ModelFolder,
    [string]$EngineFolder,
    [string]$DataFolder
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pack-Rules.ps1')
if (!$AppFolder) { $AppFolder = Join-Path $PSScriptRoot '..\release\win-unpacked' }

function Resolve-SourceFolder([string]$Value, [string]$Label) {
    $item = Get-Item -LiteralPath $Value -ErrorAction Stop
    if (!$item.PSIsContainer) { throw "$Label must be a folder." }
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "$Label must be a real folder, not a shortcut or linked folder." }
    return $item.FullName
}
function Is-InFolder([string]$Child, [string]$Parent) {
    return $Child.Equals($Parent, [StringComparison]::OrdinalIgnoreCase) -or $Child.StartsWith($Parent.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)
}
function Copy-SafeTree([string]$Source, [string]$Target, [string]$Mode, [string]$Relative = '') {
    # Python venvs contain absolute paths. Do not present one as a portable runtime.
    if (Test-Path -LiteralPath (Join-Path $Source 'pyvenv.cfg')) {
        Write-Host "Skipping computer-specific Python environment: $Relative"
        return
    }
    [IO.Directory]::CreateDirectory($Target) | Out-Null
    foreach ($item in Get-ChildItem -LiteralPath $Source -Force) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked files cannot be packed safely: $($item.FullName)" }
        $childRelative = if ($Relative) { Join-Path $Relative $item.Name } else { $item.Name }
        $packRelative=switch($Mode){'Engines'{'resources/engines/'+$childRelative} 'Models'{'resources/models/'+$childRelative} default{$childRelative}}
        $disposition=Get-WorkshopPackDisposition $packRelative $songRuntimePresent
        if($disposition -eq 'Pending'){throw "This bundle is still being prepared: $childRelative"}
        if($disposition -eq 'Exclude'){continue}
        if ($Mode -eq 'App' -and $item.Name -eq 'portable.flag') { continue }
        if ($Mode -eq 'Data' -and ($childRelative -eq 'settings' -or $childRelative -eq 'settings.json')) { continue }
        $targetItem = Join-Path $Target $item.Name
        if ($item.PSIsContainer) { Copy-SafeTree $item.FullName $targetItem $Mode $childRelative }
        else { Copy-Item -LiteralPath $item.FullName -Destination $targetItem -Force }
    }
}

$appSource = Resolve-SourceFolder $AppFolder 'AppFolder'
if (!(Test-Path -LiteralPath (Join-Path $appSource 'The Workshop.exe'))) { throw 'Build the Windows app first with npm run pack. AppFolder must contain The Workshop.exe.' }
$transferTarget = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $transferTarget) { throw 'Destination already exists. Choose a new folder. Nothing has been deleted or overwritten.' }
$modelSource = if ($ModelFolder) { Resolve-SourceFolder $ModelFolder 'ModelFolder' } else { $null }
$engineSource = if ($EngineFolder) { Resolve-SourceFolder $EngineFolder 'EngineFolder' } else { $null }
$dataSource = if ($DataFolder) { Resolve-SourceFolder $DataFolder 'DataFolder' } else { $null }
$songRuntimePresent = (Test-Path -LiteralPath (Join-Path $appSource 'resources\engines\song\runtime\python.exe')) -or ($engineSource -and (Test-Path -LiteralPath (Join-Path $engineSource 'song\runtime\python.exe')))
foreach ($source in @($appSource, $modelSource, $dataSource, $engineSource)) {
    if ($source -and (Is-InFolder $transferTarget $source)) { throw 'Destination must be outside the source folders.' }
}

Write-Host "Making a new transfer folder: $transferTarget"
Copy-SafeTree $appSource $transferTarget 'App'
if ($modelSource) { Copy-SafeTree $modelSource (Join-Path $transferTarget 'resources\models') 'Models' }
if ($engineSource) { Copy-SafeTree $engineSource (Join-Path $transferTarget 'resources\engines') 'Engines' }
if ($dataSource) { Copy-SafeTree $dataSource (Join-Path $transferTarget 'WorkshopData') 'Data' }
[IO.Directory]::CreateDirectory((Join-Path $transferTarget 'WorkshopData')) | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'portable.flag') -Destination (Join-Path $transferTarget 'portable.flag')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Start Workshop.cmd') -Destination (Join-Path $transferTarget 'Start Workshop.cmd')
foreach ($installerFile in @('Install Workshop.cmd', 'Install-Workshop.ps1', 'Test-ReleaseManifest.ps1', 'Pack-Rules.ps1')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $installerFile) -Destination (Join-Path $transferTarget $installerFile)
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\PORTABLE.md') -Destination (Join-Path $transferTarget 'START HERE.md')
$manifest = [ordered]@{createdUtc = [DateTime]::UtcNow.ToString('o'); app = 'The Workshop'; modelsIncluded = (Test-Path -LiteralPath (Join-Path $transferTarget 'resources\models')); personalOutputsIncluded = [bool]$dataSource; settingsCopied = $false; note = 'Virtual environments were omitted. Run voice setup on the destination computer if needed.'}
$manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $transferTarget 'transfer-manifest.json') -Encoding UTF8
Write-Host 'Done. Copy the whole folder to your thumb drive. On the other computer, copy it to a writable local folder and open Start Workshop.cmd.'
Write-Host 'The song server, Cora, Blender and Ollama are separate installs. See START HERE.md.'
