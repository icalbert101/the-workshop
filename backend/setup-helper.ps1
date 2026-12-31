[CmdletBinding()]
param([ValidateSet('Install','Start')][string]$Action='Install', [ValidateRange(1024,65535)][int]$Port=11435, [ValidatePattern('^[a-z0-9][a-z0-9._:-]*$')][string]$Model='qwen3.5:4b', [switch]$SkipModel)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$suiteRoot=Split-Path -Parent $PSScriptRoot
$helperRoot=Join-Path $suiteRoot 'engines\helper'
$helperExe=Join-Path $helperRoot 'ollama.exe'
$stateRoot=Join-Path $helperRoot 'state'
$modelRoot=Join-Path $suiteRoot 'models\helper'
$headers=@{'User-Agent'='Workshop-local-setup'; 'Accept'='application/vnd.github+json'}

function Start-PrivateOllama([string]$Arguments){
    $startInfo=New-Object Diagnostics.ProcessStartInfo
    $startInfo.FileName=$helperExe
    $startInfo.Arguments=$Arguments
    $startInfo.UseShellExecute=$false
    $startInfo.CreateNoWindow=$true
    $startInfo.WorkingDirectory=$helperRoot
    $startInfo.EnvironmentVariables['OLLAMA_HOST']="127.0.0.1:$Port"
    $startInfo.EnvironmentVariables['OLLAMA_MODELS']=$modelRoot
    $startInfo.EnvironmentVariables['OLLAMA_NO_CLOUD']='1'
    $startInfo.EnvironmentVariables['OLLAMA_NOHISTORY']='1'
    $startInfo.EnvironmentVariables['OLLAMA_CONTEXT_LENGTH']='4096'
    $startInfo.EnvironmentVariables['OLLAMA_NUM_PARALLEL']='1'
    $startInfo.EnvironmentVariables['OLLAMA_MAX_LOADED_MODELS']='1'
    $startInfo.EnvironmentVariables['OLLAMA_KEEP_ALIVE']='0'
    # Ollama creates a key in its child-process user profile. Redirect only that child,
    # never Windows account settings or the caller's home directory.
    $startInfo.EnvironmentVariables['USERPROFILE']=$stateRoot
    $process=New-Object Diagnostics.Process
    $process.StartInfo=$startInfo
    if(!$process.Start()){throw 'Could not start the private project helper.'}
    return $process
}

if($Action -eq 'Install' -and !(Test-Path -LiteralPath $helperExe)){
    New-Item -ItemType Directory -Path $helperRoot -Force | Out-Null
    Write-Host 'Downloading the official standalone Ollama Windows package into this app folder.'
    $release=Invoke-RestMethod -Uri 'https://api.github.com/repos/ollama/ollama/releases/latest' -Headers $headers
    $asset=$release.assets | Where-Object {$_.name -eq 'ollama-windows-amd64.zip'} | Select-Object -First 1
    if(!$asset){throw 'The official Ollama Windows package could not be found.'}
    $archive=Join-Path $helperRoot 'ollama-windows-amd64.zip'
    # curl streams large archives without PowerShell progress overhead and resumes
    # a partial transfer. The official release checksum verifies the final bytes.
    $curl=Get-Command curl.exe -ErrorAction SilentlyContinue
    if($curl -and $asset.digest -like 'sha256:*'){
        & (Join-Path $PSScriptRoot 'helper-download.ps1') -Url $asset.browser_download_url -Archive $archive -Size $asset.size -Sha256 $asset.digest.Substring(7)
    }else{Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $archive}
    $hasher=[Security.Cryptography.SHA256]::Create();$archiveStream=[IO.File]::OpenRead($archive)
    try{$actualHash=([BitConverter]::ToString($hasher.ComputeHash($archiveStream))).Replace('-','')}finally{$archiveStream.Dispose();$hasher.Dispose()}
    if($asset.digest -like 'sha256:*' -and $actualHash -ne $asset.digest.Substring(7)){throw 'Ollama download checksum did not match.'}
    Expand-Archive -LiteralPath $archive -DestinationPath $helperRoot -Force
    if(!(Test-Path -LiteralPath $helperExe)){throw 'The archive did not contain ollama.exe.'}
    Invoke-WebRequest -UseBasicParsing -Uri ('https://raw.githubusercontent.com/ollama/ollama/'+$release.tag_name+'/LICENSE') -OutFile (Join-Path $helperRoot 'LICENSE-OLLAMA.txt')
    $release.tag_name | Set-Content -LiteralPath (Join-Path $helperRoot 'installed-version.txt') -Encoding ascii
}
if(!(Test-Path -LiteralPath $helperExe)){throw 'Run project helper setup first.'}
New-Item -ItemType Directory -Path $stateRoot -Force | Out-Null
New-Item -ItemType Directory -Path $modelRoot -Force | Out-Null
# Avoid sending pulls or requests to someone else's server on this port.
$listener=New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback,$Port)
try{$listener.Start()}catch{throw "Port $Port is already in use. Stop this app's helper first or pick another private port."}finally{$listener.Stop()}
$server=Start-PrivateOllama 'serve'
try{
    $ready=$false
    for($attempt=0;$attempt -lt 60;$attempt++){
        if($server.HasExited){throw 'The project helper exited during startup. See its error above.'}
        try{$null=Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/version" -TimeoutSec 2; $ready=$true; break}catch{Start-Sleep -Seconds 1}
    }
    if(!$ready){throw 'The project helper did not become ready within one minute.'}
    if($Action -eq 'Start'){
        Write-Host "Private project helper running at http://127.0.0.1:$Port . Model: $Model"
        $server.WaitForExit()
        exit $server.ExitCode
    }
    if(!$SkipModel){
        $models=Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/tags" -TimeoutSec 10
        if(!($models.models | Where-Object {$_.name -eq $Model})){
            Write-Host "Downloading $Model into the suite. This is several gigabytes."
            $pull=Start-PrivateOllama ('pull '+$Model)
            $pull.WaitForExit()
            if($pull.ExitCode -ne 0){throw 'Project model download failed. Rerun setup to resume.'}
            $models=Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/tags" -TimeoutSec 10
        }else{Write-Host "Bundled $Model is present. No model download is needed."}
        if(!($models.models | Where-Object {$_.name -eq $Model})){throw 'The requested project model was not found after downloading.'}
        $license=Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$Port/api/show" -ContentType 'application/json' -Body (@{model=$Model}|ConvertTo-Json) -TimeoutSec 30
        $license.license | Set-Content -LiteralPath (Join-Path $helperRoot 'LICENSE-MODEL.txt') -Encoding utf8
    }
    @{ollamaUrl="http://127.0.0.1:$Port";ollamaModel=$Model} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $helperRoot 'connection.json') -Encoding utf8
    Write-Host "Helper setup finished. Start it next. App settings: http://127.0.0.1:$Port ; model $Model"
    Write-Host 'Ollama license and the downloaded model license are saved beside the helper. No Windows service or login startup was installed.'
}finally{
    if($server -and !$server.HasExited){$server.Kill();$server.WaitForExit()}
}
