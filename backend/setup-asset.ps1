param([string]$SourceCora, [string]$SuiteRoot = (Split-Path -Parent $PSScriptRoot), [string]$PythonSeed,
      [string]$ModelCache = "$env:USERPROFILE\.cache\cora_asset_factory")
$ErrorActionPreference = 'Stop'
$engine = Join-Path $SuiteRoot 'engines\asset'
$models = Join-Path $SuiteRoot 'models\asset'
if (!$SourceCora) {
    if (!(Test-Path -LiteralPath (Join-Path $engine 'python.exe'))) { throw 'Copy the full Workshop Asset Pack beside the app before setup. This pack includes the tested GPU extension.' }
    & (Join-Path $engine 'python.exe') (Join-Path $PSScriptRoot 'asset_portable.py') --check $SuiteRoot
    if ($LASTEXITCODE -ne 0) { throw 'The portable asset pack check failed.' }
    exit 0
}
if (!$PythonSeed) { $PythonSeed = Join-Path $SuiteRoot 'engines\voice' }
$packages = Join-Path $SourceCora '.backend_venvs\triposr_cuda128\Lib\site-packages'
$basePackages = Join-Path $SourceCora '.venv\Lib\site-packages'
foreach ($required in @($packages, $basePackages, (Join-Path $PythonSeed 'python312.dll'))) {
    if (!(Test-Path -LiteralPath $required)) { throw "Missing build input: $required" }
}
New-Item -ItemType Directory -Force -Path $engine,(Join-Path $engine 'Lib\site-packages'),(Join-Path $engine 'source'),(Join-Path $models 'triposr'),(Join-Path $models 'cache\hub'),(Join-Path $models 'rembg\models\u2net') | Out-Null
Get-ChildItem -LiteralPath $PythonSeed -File | Where-Object { $_.Extension -in '.exe','.dll','.pyd' -or $_.Name -in 'python312.zip','LICENSE.txt' } | Copy-Item -Destination $engine -Force
@('python312.zip','.','Lib\site-packages','source','source\TripoSR','import site') | Set-Content -LiteralPath (Join-Path $engine 'python312._pth') -Encoding ascii
# Copy packages, not a virtual environment: no absolute interpreter or activation paths.
Get-ChildItem -LiteralPath $packages | Where-Object { $_.Name -notin '__pycache__','cmake','pip' -and $_.Extension -ne '.pth' } | Copy-Item -Destination (Join-Path $engine 'Lib\site-packages') -Recurse -Force
Get-ChildItem -LiteralPath $basePackages | Where-Object { $_.Name -match '^(onnxruntime|flatbuffers|google|protobuf|rembg)(-|$)' } | Copy-Item -Destination (Join-Path $engine 'Lib\site-packages') -Recurse -Force
$triposr = Join-Path $engine 'source\TripoSR'
New-Item -ItemType Directory -Force -Path $triposr | Out-Null
foreach ($name in @('run.py','tsr','asset_factory_cuda_guard.py','LICENSE')) { Copy-Item -LiteralPath (Join-Path $SourceCora "tools\TripoSR\$name") -Destination $triposr -Recurse -Force }
Copy-Item -LiteralPath (Join-Path $SourceCora 'asset_factory\image_prep.py'),(Join-Path $SourceCora 'blender\asset_factory_blender.py') -Destination (Join-Path $engine 'source') -Force
$snapshot = Get-ChildItem -LiteralPath (Join-Path $ModelCache 'huggingface\hub\models--stabilityai--TripoSR\snapshots') -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'model.ckpt') } | Select-Object -First 1
if (!$snapshot) { throw 'The trained TripoSR model was not found.' }
Copy-Item -LiteralPath (Join-Path $snapshot.FullName 'config.yaml'),(Join-Path $snapshot.FullName 'model.ckpt') -Destination (Join-Path $models 'triposr') -Force
Copy-Item -LiteralPath (Join-Path $ModelCache 'huggingface\hub\models--facebook--dino-vitb16') -Destination (Join-Path $models 'cache\hub') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $ModelCache 'rembg\models\u2net\u2net.onnx') -Destination (Join-Path $models 'rembg\models\u2net') -Force
@{format=1; python='3.12 embedded'; cudaArchitecture='12.0+PTX'; source='Cora TripoSR tested runtime'; paths='relative'; sourceModified=$false} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $engine 'portable-pack.json') -Encoding utf8
& (Join-Path $engine 'python.exe') (Join-Path $PSScriptRoot 'asset_portable.py') --check $SuiteRoot
if ($LASTEXITCODE -ne 0) { throw 'Portable asset runtime validation failed.' }
