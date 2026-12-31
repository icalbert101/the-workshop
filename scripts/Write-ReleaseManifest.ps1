[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$AppFolder,
    [Parameter(Mandatory=$true)][string]$Version,
    [Parameter(Mandatory=$true)][string[]]$VerifiedApps,
    [Parameter(Mandatory=$true)][string[]]$RequiredFiles
)
$ErrorActionPreference='Stop'
$apps=@('song','asset','video-fix','video-create','voice','helper','render','game')
if($VerifiedApps.Count -ne 8 -or @(Compare-Object $apps $VerifiedApps).Count -ne 0){throw 'Only create the release manifest after all eight app checks have passed.'}
$root=(Get-Item -LiteralPath $AppFolder).FullName.TrimEnd('\')
$manifestPath=Join-Path $root 'release-manifest.json'
if(Test-Path -LiteralPath $manifestPath){throw 'A release manifest already exists. Preserve it before creating a new release.'}
$pending=Get-ChildItem -LiteralPath (Join-Path $root 'resources') -Recurse -File -Filter '*.incomplete' | Select-Object -First 1
if($pending){throw "Bundle still being prepared: $($pending.FullName)"}
$entries=@()
foreach($relative in (@('The Workshop.exe','resources/app.asar','portable.flag')+$RequiredFiles | Select-Object -Unique)){
    if([IO.Path]::IsPathRooted($relative)){throw 'Required file paths must be relative.'}
    $file=[IO.Path]::GetFullPath((Join-Path $root $relative))
    if(!$file.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Required file path leaves app folder.'}
    $item=Get-Item -LiteralPath $file
    if($item.PSIsContainer){throw "List exact required files, not folders: $relative"}
    $entry=[ordered]@{path=$relative.Replace('\','/');bytes=$item.Length}
    if($item.Extension -in @('.exe','.asar','.ps1','.json','.py','.pth') -or $item.Length -lt 1MB){$entry.sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash}
    $entries+=$entry
}
$manifest=[ordered]@{schemaVersion=1;version=$Version;createdUtc=[DateTime]::UtcNow.ToString('o');releaseReady=$true;apps=$VerifiedApps;files=$entries;note='Checks describe this release on the build computer, not certification of another GPU. This manifest is not a publisher signature.'}
$manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $manifestPath -Encoding UTF8
& (Join-Path $PSScriptRoot 'Test-ReleaseManifest.ps1') -AppFolder $root
