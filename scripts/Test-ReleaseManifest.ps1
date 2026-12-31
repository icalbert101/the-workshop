[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$AppFolder)
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath $AppFolder).FullName.TrimEnd('\')
$manifestPath=Join-Path $root 'release-manifest.json'
if(!(Test-Path -LiteralPath $manifestPath)){throw 'This bundle is still being prepared: its release manifest is missing. Wait for the finished transfer pack.'}
$manifest=Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$apps=@('song','asset','video-fix','video-create','voice','helper','render','game')
if($manifest.schemaVersion -ne 1 -or $manifest.releaseReady -ne $true -or @($manifest.apps).Count -ne 8 -or @(Compare-Object $apps @($manifest.apps)).Count -ne 0){throw 'This bundle is still being prepared: the eight-app release checklist is incomplete.'}
if(!@($manifest.files).Count){throw 'The release manifest contains no required files.'}
$requiredCore=@('The Workshop.exe','resources/app.asar','portable.flag')
foreach($core in $requiredCore){if(!(@($manifest.files | ForEach-Object {$_.path.Replace('\','/')}) -contains $core)){throw "Required release file missing from manifest: $core"}}
foreach($entry in $manifest.files){
    if(!$entry.path -or [IO.Path]::IsPathRooted($entry.path)){throw 'Invalid release file path.'}
    $file=[IO.Path]::GetFullPath((Join-Path $root $entry.path))
    if(!$file.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Release file path leaves the app folder.'}
    if(!(Test-Path -LiteralPath $file -PathType Leaf)){throw "This bundle is still being prepared or was copied incompletely: $($entry.path) is missing."}
    if((Get-Item -LiteralPath $file).Length -ne $entry.bytes){throw "Incomplete or changed release file: $($entry.path)"}
    if($entry.sha256 -and (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $entry.sha256){throw "Release file checksum failed: $($entry.path)"}
}
Write-Host "Release manifest verified: $($manifest.version), $(@($manifest.files).Count) required files."
