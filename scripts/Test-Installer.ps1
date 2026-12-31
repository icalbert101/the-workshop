param([Parameter(Mandatory=$true)][string]$TestRoot)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath($TestRoot)
if(Test-Path -LiteralPath $root){throw 'Choose a new test folder.'}
$source=Join-Path $root 'source'
foreach($relative in @('resources\engines\voice','resources\engines\song\runtime','resources\engines\song\environments\old','resources\engines\song\source\checkpoints','resources\models\voice','resources\models\cache','resources\engines\helper\state','WorkshopData')) {
    New-Item -ItemType Directory -Path (Join-Path $source $relative) -Force | Out-Null
}
foreach($relative in @('The Workshop.exe','resources\app.asar','portable.flag','resources\engines\voice\python.exe','resources\engines\song\runtime\python.exe','resources\engines\song\environments\old\pyvenv.cfg','resources\engines\song\source\checkpoints\weights.safetensors','resources\models\voice\weights.safetensors','resources\models\cache\private','resources\engines\helper\state\private','WorkshopData\private.wav')) {
    New-Item -ItemType File -Path (Join-Path $source $relative) | Out-Null
}
$install=Join-Path $root 'installed'
$shortcuts=Join-Path $root 'desktop-fixture'
$missingManifestRefused=$false
try { & (Join-Path $PSScriptRoot 'Install-Workshop.ps1') -Source $source -Destination $install -ValidateOnly } catch { $missingManifestRefused=$true }
if(!$missingManifestRefused){throw 'Unfinished release without manifest was accepted.'}
& (Join-Path $PSScriptRoot 'Write-ReleaseManifest.ps1') -AppFolder $source -Version 'fixture' -VerifiedApps @('song','asset','video-fix','video-create','voice','helper','render','game') -RequiredFiles @('resources\engines\voice\python.exe','resources\engines\song\runtime\python.exe','resources\engines\song\source\checkpoints\weights.safetensors')
& (Join-Path $PSScriptRoot 'Install-Workshop.ps1') -Source $source -Destination $install -ShortcutFolder $shortcuts -ValidateOnly
if(Test-Path -LiteralPath $install){throw 'Validation must not install files.'}
& (Join-Path $PSScriptRoot 'Install-Workshop.ps1') -Source $source -Destination $install -ShortcutFolder $shortcuts
foreach($relative in @('The Workshop.exe','resources\app.asar','portable.flag','resources\engines\voice\python.exe','resources\engines\song\runtime\python.exe','resources\engines\song\source\checkpoints\weights.safetensors','resources\models\voice\weights.safetensors','WorkshopData')) {
    if(!(Test-Path -LiteralPath (Join-Path $install $relative))){throw "Missing: $relative"}
}
foreach($relative in @('WorkshopData\private.wav','resources\models\cache','resources\engines\helper\state','resources\engines\song\environments')) {
    if(Test-Path -LiteralPath (Join-Path $install $relative)){throw "Private data copied: $relative"}
}
$shell=New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut((Join-Path $shortcuts 'The Workshop.lnk'))
if($shortcut.TargetPath -ne (Join-Path $install 'The Workshop.exe')){throw 'Incorrect shortcut target.'}
if($shortcut.WorkingDirectory -ne $install){throw 'Incorrect shortcut working directory.'}
[Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell) | Out-Null
foreach($badDestination in @($install,$source,(Join-Path $source 'nested'))) {
    $refused=$false
    try { & (Join-Path $PSScriptRoot 'Install-Workshop.ps1') -Source $source -Destination $badDestination -NoShortcut } catch { $refused=$true }
    if(!$refused){throw "Unsafe destination accepted: $badDestination"}
}
if(!(Test-Path -LiteralPath (Join-Path $source 'WorkshopData\private.wav'))){throw 'Source modified.'}
New-Item -ItemType File -Path (Join-Path $source 'resources\models\voice\pending.incomplete') | Out-Null
$pendingRefused=$false
try { & (Join-Path $PSScriptRoot 'Install-Workshop.ps1') -Source $source -Destination (Join-Path $root 'unfinished') -NoShortcut -ValidateOnly } catch { $pendingRefused=$_.Exception.Message -like '*still being prepared*' }
if(!$pendingRefused){throw 'Pending model download was accepted.'}
[IO.File]::WriteAllText((Join-Path $source 'The Workshop.exe'),'changed-fixture')
$changedRefused=$false
try { & (Join-Path $PSScriptRoot 'Test-ReleaseManifest.ps1') -AppFolder $source } catch { $changedRefused=$true }
if(!$changedRefused){throw 'Changed required file was accepted.'}
Write-Host 'PASS: copy, privacy, real shortcut, validate-only, path guards, missing manifest, pending download and changed required file. Fixture retained.'
