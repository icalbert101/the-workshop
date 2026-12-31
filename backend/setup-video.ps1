param([switch]$SkipModels)
$ErrorActionPreference = 'Stop'
$suiteRoot = Split-Path -Parent $PSScriptRoot
$env:HF_HOME = Join-Path $suiteRoot 'models\cache'
$env:PYTHONUTF8 = '1'
$videoEnv = Join-Path $suiteRoot 'engines\video'
$videoPython = Join-Path $videoEnv 'python.exe'
if (!(Test-Path -LiteralPath $videoPython)) {
    New-Item -ItemType Directory -Path $videoEnv -Force | Out-Null
    $archive = Join-Path $videoEnv 'python-embed.zip'
    Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' -OutFile $archive
    Expand-Archive -LiteralPath $archive -DestinationPath $videoEnv -Force
}
@('python312.zip', '.', 'Lib\site-packages', 'import site') | Set-Content -LiteralPath (Join-Path $videoEnv 'python312._pth') -Encoding ascii
if (!(Test-Path -LiteralPath (Join-Path $videoEnv 'Lib\site-packages\pip\__main__.py'))) {
    $bootstrap = Join-Path $videoEnv 'get-pip.py'
    Invoke-WebRequest -Uri 'https://bootstrap.pypa.io/get-pip.py' -OutFile $bootstrap
    & $videoPython $bootstrap --no-warn-script-location
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare video package setup.' }
}
& $videoPython -m pip install torch==2.11.0 --index-url https://download.pytorch.org/whl/cu128
if ($LASTEXITCODE -ne 0) { throw 'Could not install the video GPU runtime.' }
& $videoPython -m pip install diffusers==0.35.1 transformers==4.55.4 accelerate==1.10.1 safetensors sentencepiece ftfy imageio imageio-ffmpeg hf_xet
if ($LASTEXITCODE -ne 0) { throw 'Could not install video generation packages.' }
& $videoPython -c "import torch; from diffusers import WanPipeline, AutoencoderKLWan; assert torch.cuda.is_available(), 'CUDA unavailable'; print(torch.cuda.get_device_name(0)); print(torch.ones(8, device='cuda').sum().item())"
if ($LASTEXITCODE -ne 0) { throw 'GPU or video import check failed. Check the NVIDIA driver.' }
if (!$SkipModels) {
    & $videoPython (Join-Path $PSScriptRoot 'generative_video.py') --download (Join-Path $suiteRoot 'models\video\Wan2.1-T2V-1.3B-Diffusers')
    if ($LASTEXITCODE -ne 0) { throw 'Video model download failed. Run setup again to resume.' }
    & $videoPython (Join-Path $PSScriptRoot 'generative_video.py') --check (Join-Path $suiteRoot 'models\video\Wan2.1-T2V-1.3B-Diffusers')
    if ($LASTEXITCODE -ne 0) { throw 'Video model readiness check failed.' }
}
& $videoPython -m pip freeze | Set-Content -LiteralPath (Join-Path $videoEnv 'installed-packages.txt') -Encoding utf8
Write-Host 'Video setup finished. Make a short test clip to check actual speed, memory use and output quality.'
