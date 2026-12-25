# opencode-exosuit: from a new Windows PC to a local AI in OpenCode.
# Look first, change nothing:  .\install.ps1 -DryRun
# It installs only what is missing, and asks before it starts.
param([switch]$DryRun, [string]$ModelFolder, [string]$Model = "qwen3.5:4b")
$ErrorActionPreference = "Stop"
$Package = "github:ArthurFrangyan/opencode-exosuit"
$OldestOllama = [version]"0.40.0" # older ones refused to load newer models (error 412)

function Test-Program($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }
function Invoke-Step($text, [scriptblock]$do) {
    if ($DryRun) { Write-Host "  would do: $text"; return }
    Write-Host "  $text" -ForegroundColor Cyan
    & $do
}
function Install-Package($id) {
    winget install --id $id --exact --source winget --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE) { throw "$id could not be installed." }
    # New programs are only found with the new PATH.
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}
function Test-Ollama { try { [void](Invoke-RestMethod "http://127.0.0.1:11434/api/version" -TimeoutSec 2); $true } catch { $false } }

Write-Host "`nopencode-exosuit`n"

# 1. What is here already?
$card = if (Test-Program nvidia-smi) { (nvidia-smi --query-gpu=name,memory.total --format=csv,noheader | Select-Object -First 1) } else { "no NVIDIA card found, the AI may be slow" }
$hasOllama = Test-Program ollama
$oldOllama = $false
if ($hasOllama) {
    $text = (cmd /c "ollama --version 2>&1") -join " "
    if ($text -match "(\d+\.\d+\.\d+)") { $oldOllama = [version]$Matches[1] -lt $OldestOllama }
}
$hasOpenCode = Test-Program opencode
if (-not ($hasOllama -and $hasOpenCode) -and -not (Test-Program winget)) { throw "winget is missing. Install 'App Installer' from the Microsoft Store first." }

# 2. Where do the models go? They are big, and C: is often small.
$folder = [Environment]::GetEnvironmentVariable("OLLAMA_MODELS", "User")
if (-not $folder) { $folder = $env:OLLAMA_MODELS }
$usual = Join-Path $env:USERPROFILE ".ollama\models" # where Ollama puts them if nobody chose a folder
if (-not $folder -and (Test-Path "$usual\manifests\*")) { $folder = $usual } # with another folder, these models would be gone from Ollama
$keep = [bool]$folder
if (-not $folder) {
    $drives = Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Free } | Sort-Object Free -Descending
    $drives | ForEach-Object { Write-Host ("  {0}:  {1:N0} GB free" -f $_.Name, ($_.Free / 1GB)) }
    $folder = "$($drives[0].Name):\AI\ollama-models"
    if ($ModelFolder) { $folder = $ModelFolder }
    elseif (-not $DryRun) {
        $answer = Read-Host "Folder for the models (Enter for $folder)"
        if ($answer) { $folder = $answer }
    }
}

Write-Host "Graphics card:  $card"
Write-Host "Models go to:   $folder$(if ($keep) { ' (in use already, so it stays)' })"
Write-Host "Ollama:         $(if (-not $hasOllama) { 'will be installed' } elseif ($oldOllama) { 'too old, will be updated' } else { 'is here' })"
Write-Host "OpenCode:       $(if ($hasOpenCode) { 'is here' } else { 'will be installed' })"
Write-Host "Model:          $Model (about 3.3 GB, if it is not here yet)`n"
if (-not $DryRun -and (Read-Host "Go on? (y/n)") -notmatch "^y") { Write-Host "Nothing was changed."; return }

# 3. Settings for Ollama. They have to be there before it starts.
$wanted = [ordered]@{ OLLAMA_FLASH_ATTENTION = "1"; OLLAMA_KV_CACHE_TYPE = "q8_0" }
if (-not $keep) { $wanted.OLLAMA_MODELS = $folder }
$changed = $false
foreach ($name in $wanted.Keys) {
    if ([Environment]::GetEnvironmentVariable($name, "User") -or (Get-Item "env:$name" -ErrorAction SilentlyContinue)) { continue }
    $changed = $true
    Invoke-Step "set $name = $($wanted[$name]) for your Windows user" {
        [Environment]::SetEnvironmentVariable($name, $wanted[$name], "User")
        Set-Item "env:$name" $wanted[$name]
    }
}

# 4. Programs
if (-not $hasOllama -or $oldOllama) { Invoke-Step "install Ollama" { Install-Package "Ollama.Ollama" } }
elseif ($changed -and (Test-Ollama)) { Invoke-Step "Ollama has to be restarted for the new settings" { [void](Read-Host "  Close Ollama (icon near the clock), start it again, then press Enter") } }
if (-not $hasOpenCode) { Invoke-Step "install OpenCode" { Install-Package "Anomaly.OpenCode" } }

# 5. The model
Invoke-Step "download $Model" {
    if (-not (Test-Ollama)) { Start-Process ollama -ArgumentList "serve" -WindowStyle Hidden }
    for ($i = 0; $i -lt 60 -and -not (Test-Ollama); $i++) { Start-Sleep 1 }
    ollama pull $Model
    if ($LASTEXITCODE) { throw "$Model could not be downloaded." }
}

# 6. Our part
Invoke-Step "add opencode-exosuit to OpenCode" {
    opencode plugin add $Package
    if ($LASTEXITCODE) { throw "The plugin could not be added." }
}

if ($DryRun) { Write-Host "`nNothing was changed."; return }
Write-Host "`nDone. Now open a terminal in your project folder and type:  opencode" -ForegroundColor Green
Write-Host "Then type  /exosuit  and choose 'Set up this PC'."
