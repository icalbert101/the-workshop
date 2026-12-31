param([string]$Python = 'py', [switch]$SkipModels)
$ErrorActionPreference = 'Stop'
$suiteRoot = Split-Path -Parent $PSScriptRoot
$env:HF_HOME = Join-Path $suiteRoot 'models\cache'
$env:PYTHONUTF8 = '1'
$voiceEnv = Join-Path $suiteRoot 'engines\voice'
$voicePython = Join-Path $voiceEnv 'python.exe'
if (!(Test-Path -LiteralPath $voicePython)) {
    New-Item -ItemType Directory -Path $voiceEnv -Force | Out-Null
    $pythonArchive = Join-Path $voiceEnv 'python-embed.zip'
    Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' -OutFile $pythonArchive
    Expand-Archive -LiteralPath $pythonArchive -DestinationPath $voiceEnv -Force
}
# Relative paths make the runtime movable with the suite. This is not a venv.
@('python312.zip', '.', 'Lib\site-packages', 'import site') | Set-Content -LiteralPath (Join-Path $voiceEnv 'python312._pth') -Encoding ascii
if (!(Test-Path -LiteralPath (Join-Path $voiceEnv 'Lib\site-packages\pip\__main__.py'))) {
    $bootstrap = Join-Path $voiceEnv 'get-pip.py'
    Invoke-WebRequest -Uri 'https://bootstrap.pypa.io/get-pip.py' -OutFile $bootstrap
    & $voicePython $bootstrap --no-warn-script-location
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare pip.' }
}
& $voicePython -m pip install torch==2.11.0 torchaudio==2.11.0 --index-url https://download.pytorch.org/whl/cu128
if ($LASTEXITCODE -ne 0) { throw 'Could not install the NVIDIA runtime.' }
& $voicePython -m pip install qwen-tts==0.1.1 soundfile hf_xet
if ($LASTEXITCODE -ne 0) { throw 'Could not install the voice engine.' }
& $voicePython -c "import torch; assert torch.cuda.is_available(), 'CUDA unavailable'; print(torch.cuda.get_device_name(0)); print(torch.ones(8, device='cuda').sum().item())"
if ($LASTEXITCODE -ne 0) { throw 'GPU check failed. Update the NVIDIA driver before using Voice Studio.' }
if (!$SkipModels) {
    & $voicePython (Join-Path $PSScriptRoot 'download_voice.py') (Join-Path $suiteRoot 'models\voice')
    if ($LASTEXITCODE -ne 0) { throw 'Model download failed. Rerun setup to resume.' }
}
Write-Host 'Voice setup complete. The first take will load the model and may take a little longer.'
& $voicePython -m pip freeze | Set-Content -LiteralPath (Join-Path $voiceEnv 'installed-packages.txt') -Encoding utf8
