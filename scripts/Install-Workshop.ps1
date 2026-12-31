[CmdletBinding()]
param(
    [string]$Source = '',
    [string]$Destination = (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\The Workshop'),
    [string]$ShortcutFolder = [Environment]::GetFolderPath('Desktop'),
    [switch]$NoShortcut,
    [switch]$ValidateOnly
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Pack-Rules.ps1')
if (!$Source) {
    $Source = if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'Portable\The Workshop.exe')) { Join-Path $PSScriptRoot 'Portable' } else { $PSScriptRoot }
}
$sourceItem = Get-Item -LiteralPath $Source
if (!$sourceItem.PSIsContainer) { throw 'Source must be the complete app folder.' }
$sourceRoot = $sourceItem.FullName.TrimEnd('\')
$installRoot = [IO.Path]::GetFullPath($Destination).TrimEnd('\')
if ($installRoot.Equals($sourceRoot, [StringComparison]::OrdinalIgnoreCase) -or $installRoot.StartsWith($sourceRoot + '\', [StringComparison]::OrdinalIgnoreCase) -or $sourceRoot.StartsWith($installRoot + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Choose a destination outside the source folder.' }
foreach ($required in @('The Workshop.exe', 'resources\app.asar', 'portable.flag')) {
    if (!(Test-Path -LiteralPath (Join-Path $sourceRoot $required) -PathType Leaf)) { throw "The complete app is required. Missing: $required" }
}
if ($sourceItem.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The source must not be a linked folder.' }
& (Join-Path $PSScriptRoot 'Test-ReleaseManifest.ps1') -AppFolder $sourceRoot
$files = [Collections.Generic.List[object]]::new()
$embeddedSong = Test-Path -LiteralPath (Join-Path $sourceRoot 'resources\engines\song\runtime\python.exe') -PathType Leaf
function Inspect-Tree([string]$Folder, [string]$Relative = '') {
    if (Test-Path -LiteralPath (Join-Path $Folder 'pyvenv.cfg')) { throw "Computer-specific Python environment cannot be installed portably: $Relative" }
    foreach ($item in Get-ChildItem -LiteralPath $Folder -Force) {
        $rel = if ($Relative) { Join-Path $Relative $item.Name } else { $item.Name }
        $disposition=Get-WorkshopPackDisposition $rel $embeddedSong
        if ($disposition -eq 'Pending') { throw "This bundle is still being prepared: $rel has not finished downloading." }
        if ($disposition -eq 'Exclude') { continue }
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked files cannot be installed safely: $rel" }
        if ($item.PSIsContainer) { Inspect-Tree $item.FullName $rel }
        else { $files.Add([PSCustomObject]@{ Source=$item.FullName; Relative=$rel; Length=$item.Length }) }
    }
}
Inspect-Tree $sourceRoot
$bytes = ($files | Measure-Object -Property Length -Sum).Sum
Write-Host ('App pack checked: {0:N1} GB, {1} files. Personal outputs and settings are excluded.' -f ($bytes / 1GB), $files.Count)
if ($ValidateOnly) { return }
if (Test-Path -LiteralPath $installRoot) { throw "Destination already exists: $installRoot. Choose a new folder. Existing work has not been changed." }
$shortcutPath = Join-Path $ShortcutFolder 'The Workshop.lnk'
if (!$NoShortcut -and (Test-Path -LiteralPath $shortcutPath)) { throw 'The Workshop desktop shortcut already exists. Use -NoShortcut or choose a different ShortcutFolder.' }
$driveRoot = [IO.Path]::GetPathRoot($installRoot)
$drive = [IO.DriveInfo]::new($driveRoot)
if ($drive.IsReady -and $drive.AvailableFreeSpace -lt ($bytes + 512MB)) { throw 'The destination needs more free space. Allow room for the app plus your generated files.' }
[IO.Directory]::CreateDirectory($installRoot) | Out-Null
$index = 0
foreach ($file in $files) {
    $target = Join-Path $installRoot $file.Relative
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
    Copy-Item -LiteralPath $file.Source -Destination $target
    if ((Get-Item -LiteralPath $target).Length -ne $file.Length) { throw "Copy verification failed: $($file.Relative)" }
    $index++
    if ($index % 100 -eq 0) { Write-Progress -Activity 'Installing The Workshop' -Status "$index of $($files.Count) files" -PercentComplete ($index / $files.Count * 100) }
}
foreach ($critical in @('The Workshop.exe', 'resources\app.asar')) {
    if ((Get-FileHash -LiteralPath (Join-Path $sourceRoot $critical)).Hash -ne (Get-FileHash -LiteralPath (Join-Path $installRoot $critical)).Hash) { throw "File verification failed: $critical" }
}
& (Join-Path $PSScriptRoot 'Test-ReleaseManifest.ps1') -AppFolder $installRoot
[IO.Directory]::CreateDirectory((Join-Path $installRoot 'WorkshopData')) | Out-Null
if (!$NoShortcut) {
    [IO.Directory]::CreateDirectory($ShortcutFolder) | Out-Null
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = Join-Path $installRoot 'The Workshop.exe'
    $shortcut.WorkingDirectory = $installRoot
    $shortcut.Description = 'The Workshop creative tools'
    $customIcon = Join-Path $installRoot 'resources\workshop.ico'
    $shortcut.IconLocation = if (Test-Path -LiteralPath $customIcon) { $customIcon + ',0' } else { (Join-Path $installRoot 'The Workshop.exe') + ',0' }
    $shortcut.Save()
    if (!(Test-Path -LiteralPath $shortcutPath)) { throw 'App copied, but the desktop shortcut could not be saved.' }
    [Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell) | Out-Null
}
Write-Progress -Activity 'Installing The Workshop' -Completed
Write-Host "Installed and copy-checked: $installRoot"
if (!$NoShortcut) { Write-Host "Desktop shortcut: $shortcutPath" }
Write-Host 'Open The Workshop to check its engines on this computer. Windows security settings are unchanged.'
