[CmdletBinding()]
param([Parameter(Mandatory)][string]$ModelRoot)
$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$registry='https://registry.ollama.ai/v2/library/qwen3.5'
$manifestText=(Invoke-WebRequest -UseBasicParsing -Uri "$registry/manifests/4b").Content
if($manifestText -is [byte[]]){$manifestText=[Text.Encoding]::UTF8.GetString($manifestText)}
$manifest=$manifestText|ConvertFrom-Json
if($manifest.schemaVersion -ne 2){throw 'Unexpected official model manifest.'}
$blobRoot=Join-Path $ModelRoot 'blobs';New-Item -ItemType Directory -Path $blobRoot -Force | Out-Null
foreach($blob in @($manifest.config)+@($manifest.layers)){
    if($blob.digest -notmatch '^sha256:[a-f0-9]{64}$' -or $blob.size -le 0 -or $blob.size -gt 4GB){throw 'Invalid model blob metadata.'}
    $target=Join-Path $blobRoot $blob.digest.Replace(':','-')
    & (Join-Path $PSScriptRoot 'helper-download.ps1') -Url "$registry/blobs/$($blob.digest)" -Archive $target -Size $blob.size -Sha256 $blob.digest.Substring(7)
}
$manifestRoot=Join-Path $ModelRoot 'manifests\registry.ollama.ai\library\qwen3.5';New-Item -ItemType Directory -Path $manifestRoot -Force | Out-Null
[IO.File]::WriteAllText((Join-Path $manifestRoot '4b'),$manifestText,(New-Object Text.UTF8Encoding($false)))
Write-Host 'Official qwen3.5:4b model and all blob checksums verified.'
