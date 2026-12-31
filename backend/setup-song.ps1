[CmdletBinding()]
param([ValidateSet('Install','Start')][string]$Action='Install', [ValidateRange(1024,65535)][int]$Port=8001, [switch]$SkipModels)
$ErrorActionPreference='Stop'
$suiteRoot=Split-Path -Parent $PSScriptRoot
$songRoot=Join-Path $suiteRoot 'engines\song'
$sourceRoot=Join-Path $songRoot 'source'
$uvRoot=Join-Path $songRoot 'uv'
$uvExe=Join-Path $uvRoot 'uv.exe'
$headers=@{'User-Agent'='Workshop-local-setup'; 'Accept'='application/vnd.github+json'}
# Keep Python, caches and this PC's environment inside the suite. No PATH or registry edits.
$env:UV_CACHE_DIR=Join-Path $songRoot 'cache'
$env:UV_PYTHON_INSTALL_DIR=Join-Path $songRoot 'python'
$env:UV_PYTHON_INSTALL_BIN='false'
$env:UV_PYTHON_INSTALL_REGISTRY='false'
$env:UV_NO_MODIFY_PATH='true'
$env:UV_PYTHON_PREFERENCE='only-managed'
$env:HF_HOME=Join-Path $suiteRoot 'models\cache'
$env:ACESTEP_CHECKPOINTS_DIR=Join-Path $sourceRoot 'checkpoints'
$env:ACESTEP_LM_BACKEND='pt'
$env:ACESTEP_INIT_LLM='auto'
$env:ACESTEP_LM_MODEL_PATH='acestep-5Hz-lm-1.7B'
$env:ACESTEP_OFFLOAD_TO_CPU='true'
$env:ACESTEP_OFFLOAD_DIT_TO_CPU='true'
$env:ACESTEP_LM_OFFLOAD_TO_CPU='true'
$env:ACESTEP_USE_FLASH_ATTENTION='false'
$env:ACESTEP_NO_INIT='false'
$env:PYTHONIOENCODING='utf-8'
$env:ACESTEP_CONFIG_PATH='acestep-v15-turbo'
$env:ACESTEP_DOWNLOAD_SOURCE='huggingface'
$env:PYTHONUTF8='1'
$machineBytes=[Text.Encoding]::UTF8.GetBytes([Environment]::MachineName+'|'+[IO.Path]::GetFullPath($songRoot))
$hash=[Security.Cryptography.SHA256]::Create()
try{$machineId=([BitConverter]::ToString($hash.ComputeHash($machineBytes))).Replace('-','').Substring(0,16)}finally{$hash.Dispose()}
$env:UV_PROJECT_ENVIRONMENT=Join-Path $songRoot ('environments\'+$machineId)
$portablePython=Join-Path $songRoot 'runtime\python.exe'
if(Test-Path -LiteralPath $portablePython){
    if($Action -eq 'Install'){
        & $portablePython -c "import torch; import acestep.api_server; assert torch.cuda.is_available(), 'CUDA unavailable'; print(torch.cuda.get_device_name(0)); print(torch.ones(8,device='cuda').sum().item())"
        if($LASTEXITCODE -ne 0){throw 'The bundled song runtime failed its GPU/import check.'}
        foreach($model in @('acestep-v15-turbo','vae','Qwen3-Embedding-0.6B','acestep-5Hz-lm-1.7B','acestep-5Hz-lm-0.6B')){
            if(!(Get-ChildItem -LiteralPath (Join-Path $env:ACESTEP_CHECKPOINTS_DIR $model) -Filter '*.safetensors' -ErrorAction SilentlyContinue)){throw "Missing song model: $model. Restore the complete engine pack."}
        }
        Write-Host 'Bundled portable song engine is installed. No internet setup is needed.'
        exit 0
    }
    & $portablePython -m acestep.api_server --host 127.0.0.1 --port $Port
    exit $LASTEXITCODE
}

if($Action -eq 'Install'){
    New-Item -ItemType Directory -Path $songRoot -Force | Out-Null
    if(!(Test-Path -LiteralPath $uvExe)){
        Write-Host 'Downloading the official uv package manager into this app folder.'
        $release=Invoke-RestMethod -Uri 'https://api.github.com/repos/astral-sh/uv/releases/latest' -Headers $headers
        $asset=$release.assets | Where-Object {$_.name -eq 'uv-x86_64-pc-windows-msvc.zip'} | Select-Object -First 1
        if(!$asset){throw 'The official uv Windows download could not be found.'}
        $archive=Join-Path $songRoot 'uv-windows.zip'
        Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $archive
        if($asset.digest -like 'sha256:*' -and (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $asset.digest.Substring(7)){throw 'uv download checksum did not match.'}
        Expand-Archive -LiteralPath $archive -DestinationPath $uvRoot -Force
        if(!(Test-Path -LiteralPath $uvExe)){throw 'The uv archive did not contain uv.exe.'}
        foreach($license in @('LICENSE-APACHE','LICENSE-MIT')){Invoke-WebRequest -UseBasicParsing -Uri ('https://raw.githubusercontent.com/astral-sh/uv/'+$release.tag_name+'/'+$license) -OutFile (Join-Path $uvRoot $license)}
    }
    if(!(Test-Path -LiteralPath (Join-Path $sourceRoot 'pyproject.toml'))){
        if(Test-Path -LiteralPath $sourceRoot){throw 'Song source folder is incomplete. Keep it for inspection and choose a clean app folder to retry.'}
        Write-Host 'Downloading the official ACE-Step 1.5 source. Its license stays with the files.'
        $commit=Invoke-RestMethod -Uri 'https://api.github.com/repos/ace-step/ACE-Step-1.5/commits/main' -Headers $headers
        if($commit.sha -notmatch '^[a-f0-9]{40}$'){throw 'Could not verify the ACE-Step source revision.'}
        $archive=Join-Path $songRoot ('ace-step-'+$commit.sha+'.zip')
        $stage=Join-Path $songRoot ('unpack-'+[Guid]::NewGuid().ToString('N'))
        Invoke-WebRequest -UseBasicParsing -Uri ('https://codeload.github.com/ace-step/ACE-Step-1.5/zip/'+$commit.sha) -OutFile $archive
        Expand-Archive -LiteralPath $archive -DestinationPath $stage
        $extracted=@(Get-ChildItem -LiteralPath $stage -Directory)
        if($extracted.Count -ne 1 -or !(Test-Path -LiteralPath (Join-Path $extracted[0].FullName 'pyproject.toml'))){throw 'The source archive has an unexpected layout.'}
        # Copy only into a brand-new target; preserve the archive and staging files.
        Copy-Item -LiteralPath $extracted[0].FullName -Destination $sourceRoot -Recurse
        $commit.sha | Set-Content -LiteralPath (Join-Path $songRoot 'source-revision.txt') -Encoding ascii
    }
    Write-Host 'Preparing Python and the official locked ACE-Step packages. This can be a large download.'
    & $uvExe python install 3.12
    if($LASTEXITCODE -ne 0){throw 'Could not install the private song Python runtime.'}
    & $uvExe sync --project $sourceRoot --python 3.12 --locked
    if($LASTEXITCODE -ne 0){throw 'ACE-Step package setup failed. The upstream package errors above explain the missing requirement.'}
    & $uvExe run --project $sourceRoot --no-sync python -c "import torch; import acestep.api_server; assert torch.cuda.is_available(), 'CUDA unavailable'; print(torch.cuda.get_device_name(0)); print(torch.ones(8,device='cuda').sum().item())"
    if($LASTEXITCODE -ne 0){throw 'Song GPU/import check failed. Check the NVIDIA driver and messages above.'}
    if(!$SkipModels){
        & $uvExe run --project $sourceRoot --no-sync acestep-download --dir $env:ACESTEP_CHECKPOINTS_DIR
        if($LASTEXITCODE -ne 0){throw 'Song model download failed. Rerun setup to resume.'}
        # The 8 GB tier uses this smaller planner with the same music decoder.
        & $uvExe run --project $sourceRoot --no-sync acestep-download --model acestep-5Hz-lm-0.6B --skip-main --dir $env:ACESTEP_CHECKPOINTS_DIR
        if($LASTEXITCODE -ne 0){throw 'The 8 GB song planner download failed. Rerun setup to resume.'}
    }
    Write-Host 'Building the movable song runtime. This avoids rebuilding Python on your other computer.'
    $runtimeRoot=Join-Path $songRoot 'runtime'
    $embedArchive=Join-Path $songRoot 'python-3.12.10-embed.zip'
    if(!(Test-Path -LiteralPath $embedArchive)){Invoke-WebRequest -UseBasicParsing -Uri 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' -OutFile $embedArchive}
    Expand-Archive -LiteralPath $embedArchive -DestinationPath $runtimeRoot -Force
    $packages=Join-Path $runtimeRoot 'Lib\site-packages'
    New-Item -ItemType Directory -Path $packages -Force | Out-Null
    Get-ChildItem -LiteralPath (Join-Path $env:UV_PROJECT_ENVIRONMENT 'Lib\site-packages') | Where-Object {$_.Extension -ne '.pth'} | Copy-Item -Destination $packages -Recurse -Force
    @('python312.zip','.','Lib\site-packages','..\source','..\source\acestep\third_parts\nano-vllm','import site') | Set-Content -LiteralPath (Join-Path $runtimeRoot 'python312._pth') -Encoding ascii
    & $portablePython -c "import torch; import acestep.api_server; assert torch.cuda.is_available(); print(torch.cuda.get_device_name(0))"
    if($LASTEXITCODE -ne 0){throw 'Portable song runtime import check failed.'}
    Write-Host 'Song setup finished. Start the song engine next; a completed song is still needed to check this computer.'
    Write-Host 'ACE-Step source: MIT license (included in source). Model licenses stay with downloaded checkpoints. uv: MIT/Apache-2.0 (included).'
    exit 0
}
if(!(Test-Path -LiteralPath $uvExe) -or !(Test-Path -LiteralPath (Join-Path $env:UV_PROJECT_ENVIRONMENT 'Scripts\python.exe'))){throw 'Run song setup on this computer first. Copied Python environments are not reused on another PC or at a new path.'}
Write-Host "Starting local song engine at http://127.0.0.1:$Port . Keep this process running while making songs."
Write-Host 'GPU memory settings are chosen by ACE-Step. Short single songs are the safest first test on an 8 GB card.'
& $uvExe run --project $sourceRoot --no-sync python -m acestep.api_server --host 127.0.0.1 --port $Port --download-source huggingface
exit $LASTEXITCODE
