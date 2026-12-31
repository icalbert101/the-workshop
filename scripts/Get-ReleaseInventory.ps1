[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$AppFolder,[Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'Pack-Rules.ps1')
$root=(Get-Item -LiteralPath $AppFolder).FullName.TrimEnd('\')
$required=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach($relative in @(
 'The Workshop.exe','resources/app.asar','portable.flag','Install Workshop.cmd','Install-Workshop.ps1','Test-ReleaseManifest.ps1','Pack-Rules.ps1',
 'resources/engines/voice/python.exe','resources/engines/asset/python.exe','resources/engines/video/python.exe',
 'resources/engines/song/runtime/python.exe','resources/engines/helper/ollama.exe','resources/tools/blender/blender.exe','resources/tools/ffmpeg.exe',
 'resources/models/voice/Qwen3-TTS-12Hz-1.7B-CustomVoice/model.safetensors','resources/models/voice/Qwen3-TTS-12Hz-1.7B-VoiceDesign/model.safetensors',
 'resources/models/asset/triposr/model.ckpt','resources/models/asset/rembg/models/u2net/u2net.onnx',
 'resources/models/helper/manifests/registry.ollama.ai/library/qwen3.5/4b',
 'resources/models/video/Wan2.1-T2V-1.3B-Diffusers/model_index.json',
 'resources/models/video/Wan2.1-T2V-1.3B-Diffusers/vae/diffusion_pytorch_model.safetensors',
 'resources/models/video/Wan2.1-T2V-1.3B-Diffusers/transformer/diffusion_pytorch_model.safetensors.index.json',
 'resources/models/video/Wan2.1-T2V-1.3B-Diffusers/text_encoder/model.safetensors.index.json',
 'resources/engines/song/source/checkpoints/acestep-v15-turbo/model.safetensors',
 'resources/engines/song/source/checkpoints/acestep-5Hz-lm-1.7B/model.safetensors',
 'resources/engines/song/source/checkpoints/acestep-5Hz-lm-0.6B/model.safetensors',
 'resources/engines/song/source/checkpoints/Qwen3-Embedding-0.6B/model.safetensors',
 'resources/engines/song/source/checkpoints/vae/diffusion_pytorch_model.safetensors'
)){[void]$required.Add($relative)}
$embeddedSong=Test-Path -LiteralPath (Join-Path $root 'resources/engines/song/runtime/python.exe')
$pending=[Collections.Generic.List[string]]::new()
function Inventory-Tree([string]$Folder){
    if(Test-Path -LiteralPath (Join-Path $Folder 'pyvenv.cfg')){throw 'A nonportable Python environment remains in the install payload.'}
    foreach($item in Get-ChildItem -LiteralPath $Folder -Force){
        $relative=$item.FullName.Substring($root.Length+1).Replace('\','/')
        $disposition=Get-WorkshopPackDisposition $relative $embeddedSong
        if($disposition -eq 'Pending'){$pending.Add($relative);continue}
        if($disposition -eq 'Exclude' -or $relative -eq 'release-manifest.json'){continue}
        if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Linked payload file cannot be inventoried: $relative"}
        if($item.PSIsContainer){Inventory-Tree $item.FullName;continue}
        [void]$required.Add($relative)
        if($item.Name -like '*.index.json'){
            $index=Get-Content -LiteralPath $item.FullName -Raw | ConvertFrom-Json
            if($index.weight_map){foreach($shard in ($index.weight_map.PSObject.Properties.Value | Select-Object -Unique)){
                $target=[IO.Path]::GetFullPath((Join-Path $item.DirectoryName $shard))
                if(!$target.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Model index leaves the app folder.'}
                [void]$required.Add($target.Substring($root.Length+1).Replace('\','/'))
            }}
        }
    }
}
Inventory-Tree $root
$helperManifest=Join-Path $root 'resources/models/helper/manifests/registry.ollama.ai/library/qwen3.5/4b'
if(Test-Path -LiteralPath $helperManifest){
    $helper=Get-Content -LiteralPath $helperManifest -Raw | ConvertFrom-Json
    foreach($layer in (@($helper.config)+@($helper.layers))){if($layer.digest){[void]$required.Add('resources/models/helper/blobs/'+$layer.digest.Replace(':','-'))}}
}
$files=@($required | Sort-Object)
$missing=@($files | Where-Object {!(Test-Path -LiteralPath (Join-Path $root $_) -PathType Leaf)})
$result=[ordered]@{inventoryOnly=$true;releaseReady=$false;note='All retained payload files are listed, including DLLs, Python packages, embedded Python ZIPs and Blender resources. Complete engine checks before manifest creation, then test the relocated install.';requiredFiles=$files;missing=$missing;pendingDownloads=@($pending)}
$result | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $OutputPath -Encoding UTF8
Write-Host "Inventory: $($files.Count) required files; $($missing.Count) missing. This does not certify release readiness."
