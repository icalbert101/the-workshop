# Shared rules for full-app inventory, installation and transfer copies.
function Get-WorkshopPackDisposition([string]$Relative, [bool]$EmbeddedSong = $false) {
    $rel=$Relative.Replace('\','/').TrimStart('/')
    if($rel -match '(^|/)[^/]*(\.incomplete|\.part)$' -or $rel -match '^resources/models/helper/blobs/[^/]*-partial'){return 'Pending'}
    if($rel -match '^WorkshopData(/|$)' -or $rel -match '(^|/)(__pycache__|\.git|\.cache)(/|$)'){return 'Exclude'}
    if($rel -match '^resources/models/cache(/|$)' -or $rel -match '^resources/engines/helper/(state(/|$)|connection\.json$|ollama-windows-amd64\.zip)'){return 'Exclude'}
    if($EmbeddedSong -and $rel -match '^resources/engines/song/(environments|cache|python|uv)(/|$)'){return 'Exclude'}
    return 'Include'
}
