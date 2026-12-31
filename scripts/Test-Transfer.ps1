param([Parameter(Mandatory=$true)][string]$TestRoot)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath($TestRoot)
if(Test-Path -LiteralPath $root){throw 'Choose a new test folder.'}
foreach($relative in @('fake-app\resources\engines\voice','fake-app\resources\runtimes\old-env','fake-app\WorkshopData','models\voice','data\jobs','data\settings')){
    New-Item -ItemType Directory -Path (Join-Path $root $relative) -Force | Out-Null
}
foreach($relative in @('fake-app\The Workshop.exe','fake-app\resources\engines\voice\python.exe','fake-app\resources\runtimes\old-env\pyvenv.cfg','fake-app\WorkshopData\private.txt','models\voice\config.json','data\jobs\keep.wav','data\settings.json','data\settings\machine.json')){
    New-Item -ItemType File -Path (Join-Path $root $relative) | Out-Null
}
$destination=Join-Path $root 'transfer'
& (Join-Path $PSScriptRoot 'Make-Transfer.ps1') -Destination $destination -AppFolder (Join-Path $root 'fake-app') -ModelFolder (Join-Path $root 'models') -DataFolder (Join-Path $root 'data')
foreach($relative in @('The Workshop.exe','portable.flag','Start Workshop.cmd','START HERE.md','transfer-manifest.json','resources\models\voice\config.json','resources\engines\voice\python.exe','WorkshopData\jobs\keep.wav')){
    if(!(Test-Path -LiteralPath (Join-Path $destination $relative))){throw "Missing expected file: $relative"}
}
foreach($relative in @('resources\runtimes\old-env','WorkshopData\private.txt','WorkshopData\settings.json','WorkshopData\settings')){
    if(Test-Path -LiteralPath (Join-Path $destination $relative)){throw "Unexpected copied file: $relative"}
}
$refused=$false
try {& (Join-Path $PSScriptRoot 'Make-Transfer.ps1') -Destination $destination -AppFolder (Join-Path $root 'fake-app')}catch{$refused=$true}
if(!$refused){throw 'An existing destination must be refused.'}
if(!(Test-Path -LiteralPath (Join-Path $root 'data\settings.json'))){throw 'Source was changed.'}
Write-Host 'PASS: app/runtime/model/output copies, settings and venv exclusions, source preservation, overwrite refusal.'
Write-Host "Test fixture retained at $root"
