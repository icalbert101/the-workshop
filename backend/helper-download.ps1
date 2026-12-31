[CmdletBinding()]
param([Parameter(Mandatory)][string]$Url,[Parameter(Mandatory)][string]$Archive,[Parameter(Mandatory)][long]$Size,[Parameter(Mandatory)][string]$Sha256)
$ErrorActionPreference='Stop'
if($Url -notmatch '^https://github\.com/ollama/ollama/releases/download/[a-zA-Z0-9._-]+/ollama-windows-amd64\.zip$|^https://registry\.ollama\.ai/v2/library/qwen3\.5/blobs/sha256:[a-f0-9]{64}$' -or $Sha256 -notmatch '^[a-fA-F0-9]{64}$'){throw 'Expected an official Ollama asset URL and checksum.'}
$curl=(Get-Command curl.exe -ErrorAction Stop).Source
$offset=0L
if(Test-Path -LiteralPath $Archive){$offset=(Get-Item -LiteralPath $Archive).Length}
if($offset -gt $Size){throw 'Existing archive is larger than this release. Preserve it and retry with a new archive path.'}
$jobs=@()
try{
    if($offset -lt $Size){
        $connections=8;if(($Size-$offset) -lt 16MB){$connections=1}
        $chunk=[long][Math]::Ceiling(($Size-$offset)/[double]$connections)
        for($begin=$offset;$begin -lt $Size;$begin+=$chunk){
            $end=[Math]::Min($Size-1,$begin+$chunk-1)
            $part="$Archive.$begin-$end.part"
            $length=$end-$begin+1
            $process=$null
            if(!(Test-Path -LiteralPath $part) -or (Get-Item -LiteralPath $part).Length -ne $length){
                $curlArgs=@('--fail','--location','--silent','--show-error','--retry','4','--range',"$begin-$end",'--max-filesize',"$length",'--output',('"'+$part+'"'),('"'+$Url+'"'))
                $process=Start-Process -FilePath $curl -ArgumentList $curlArgs -PassThru -WindowStyle Hidden
            }
            $jobs+=@{Process=$process;Path=$part;Length=$length}
        }
        Write-Host "Downloading $($Size-$offset) remaining bytes in $($jobs.Count) bounded connections. Existing bytes stay intact."
        foreach($job in $jobs){
            if($job.Process){$job.Process.WaitForExit();if($job.Process.ExitCode -ne 0){throw 'An official download segment failed. Rerun setup to retry.'}}
            if((Get-Item -LiteralPath $job.Path).Length -ne $job.Length){throw 'Download server did not return the requested byte range.'}
        }
        if((Test-Path -LiteralPath $Archive) -and (Get-Item -LiteralPath $Archive).Length -ne $offset){throw 'Archive changed during download. Refusing concurrent writes.'}
        $output=[IO.File]::Open($Archive,[IO.FileMode]::Append,[IO.FileAccess]::Write)
        try{foreach($job in $jobs){$partStream=[IO.File]::OpenRead($job.Path);try{$partStream.CopyTo($output)}finally{$partStream.Dispose()}}}finally{$output.Dispose()}
    }
    $hasher=[Security.Cryptography.SHA256]::Create();$archiveStream=[IO.File]::OpenRead($Archive)
    try{$actualHash=([BitConverter]::ToString($hasher.ComputeHash($archiveStream))).Replace('-','')}finally{$archiveStream.Dispose();$hasher.Dispose()}
    if((Get-Item -LiteralPath $Archive).Length -ne $Size -or $actualHash -ne $Sha256){throw 'Official Ollama archive size/checksum verification failed. No files were installed.'}
    Write-Host 'Official Ollama archive checksum verified.'
    foreach($job in $jobs){Remove-Item -LiteralPath $job.Path -Force}
    # Also clear segments left by an earlier interrupted run that used different byte offsets.
    Get-ChildItem -LiteralPath (Split-Path -Parent $Archive) -Filter ((Split-Path -Leaf $Archive)+'.*.part') -File -ErrorAction SilentlyContinue | Remove-Item -Force
}finally{
    foreach($job in $jobs){if($job.Process -and !$job.Process.HasExited){$job.Process.Kill();$job.Process.WaitForExit()}}
}
